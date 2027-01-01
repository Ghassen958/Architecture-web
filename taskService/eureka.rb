# frozen_string_literal: true

# Eureka registration and discovery through its REST API, plus the
# health/info/metrics endpoints.
require 'grpc'
require 'json'
require 'net/http'
require 'socket'
require 'webrick'

# Minimal REST client for the Eureka server
class EurekaClient
    attr_reader :logger

    def initialize(url, logger)
        @url = url.to_s.chomp('/')
        @logger = logger
    end

    def enabled?
        !@url.empty?
    end

    def call(method, path, body = nil)
        uri = URI(@url + path)
        request = Net::HTTP.const_get(method.capitalize).new(uri)
        request['Accept'] = 'application/json'
        request['Content-Type'] = 'application/json'
        request.body = JSON.generate(body) if body
        Net::HTTP.start(uri.host, uri.port, open_timeout: 3, read_timeout: 3) { |http| http.request(request) }
    end

    # gRPC addresses of the instances that are UP
    def grpc_addresses(name)
        response = call('GET', "/apps/#{name.upcase}")
        return [] if response.code == '404'
        raise "GET #{name}: HTTP #{response.code}" unless response.code == '200'

        up = JSON.parse(response.body)['application']['instance'].select { |i| i['status'] == 'UP' }
        up.map { |i| "#{i['ipAddr']}:#{i['metadata']['gRPC_port']}" }.sort
    end
end

# POST to register, PUT as heartbeat, DELETE when stopping
class Registration
    attr_reader :name, :instance_id

    def initialize(eureka, name, grpc_port, http_port, health_check)
        @eureka = eureka
        @name = name
        @grpc_port = grpc_port
        @http_port = http_port
        @health_check = health_check
        @renewal = (ENV['EUREKA_HEARTBEAT_SECONDS'] || 30).to_i
        @lease = (ENV['EUREKA_LEASE_SECONDS'] || 90).to_i
        @ip = Socket.ip_address_list.find { |a| a.ipv4? && !a.ipv4_loopback? }&.ip_address || '127.0.0.1'
        @instance_id = "#{@ip}:#{name}:#{http_port}"
        @path = "/apps/#{name.upcase}"
        @stop = Queue.new
    end

    def healthy?
        @health_check.call
    end

    def start
        return @eureka.logger.info('EUREKA_URL is not set: running without Eureka') unless @eureka.enabled?

        @thread = Thread.new do
            loop do
                delay = beat ? @renewal : 5
                break if stopped_within?(delay)
            end
        end
    end

    def stop
        return unless @thread

        @stop << true
        # A heartbeat in progress could register the instance again after the DELETE
        @thread.join(4)
        @eureka.call('DELETE', "#{@path}/#{@instance_id}")
        @eureka.logger.info("Eureka: #{@instance_id} deregistered")
    rescue StandardError => e
        @eureka.logger.warn("Eureka: deregistration failed: #{e.message}")
    end

    private

    def stopped_within?(seconds)
        deadline = Time.now + seconds
        sleep 0.2 while @stop.empty? && Time.now < deadline
        !@stop.empty?
    end

    def beat
        status = healthy? ? 'UP' : 'DOWN'
        if status == @status
            code = @eureka.call('PUT', "#{@path}/#{@instance_id}").code
            return true if code == '200'
            # 404: Eureka restarted or evicted this instance, so register again
            raise "heartbeat: HTTP #{code}" unless code == '404'
        end
        code = @eureka.call('POST', @path, instance: instance(status)).code
        raise "registration: HTTP #{code}" unless code == '204'

        @status = status
        @eureka.logger.info("Eureka: #{@instance_id} registered as #{status}")
        true
    rescue StandardError => e
        @eureka.logger.warn("Eureka: #{e.message}")
        @status = nil
        false
    end

    def instance(status)
        base = "http://#{@ip}:#{@http_port}"
        {
            instanceId: @instance_id, app: @name.upcase, vipAddress: @name,
            hostName: @ip, ipAddr: @ip, status: status,
            port: { '$' => @http_port, '@enabled' => 'true' },
            homePageUrl: "#{base}/info", statusPageUrl: "#{base}/info", healthCheckUrl: "#{base}/health",
            metadata: { 'gRPC_port' => @grpc_port.to_s, 'language' => 'Ruby' },
            leaseInfo: { renewalIntervalInSecs: @renewal, durationInSecs: @lease },
            dataCenterInfo: {
                '@class' => 'com.netflix.appinfo.InstanceInfo$DefaultDataCenterInfo', name: 'MyOwn'
            }
        }
    end
end

# Client-side discovery: asks Eureka for the instances, then picks one itself (Round Robin)
class DiscoveredStub
    CACHE_SECONDS = 5
    CALL_TIMEOUT = 1.5
    # How long a silent instance is avoided, while Eureka has not evicted it yet
    AVOID_SECONDS = 60

    def initialize(eureka, name, stub_class)
        @eureka = eureka
        @name = name
        @stub_class = stub_class
        @mutex = Mutex.new
        @stubs = {}
        @avoided = {}
        @next = 0
        @expires = Time.at(0)
    end

    def method_missing(method, request)
        attempts = 0
        begin
            attempts += 1
            address = nil
            address, stub = pick
            stub.public_send(method, request, deadline: Time.now + CALL_TIMEOUT,
                                              metadata: { 'x-correlation-id' => Metrics.correlation_id })
        rescue GRPC::Unavailable, GRPC::DeadlineExceeded
            # The instance may have just crashed: avoid it and try another one.
            # Repeating is safe because this service only reads from the others.
            avoid(address) if address
            retry if attempts < 2
            raise
        end
    end

    def respond_to_missing?(method, include_private = false)
        @stub_class.method_defined?(method) || super
    end

    private

    def pick
        @mutex.synchronize do
            refresh if Time.now >= @expires
            raise GRPC::Unavailable, "no instance of #{@name} in Eureka" if @stubs.empty?

            # If every instance is avoided, try them anyway
            usable = @stubs.keys.reject { |a| @avoided.key?(a) }
            usable = @stubs.keys if usable.empty?
            @next += 1
            address = usable[@next % usable.size]
            [address, @stubs[address]]
        end
    end

    def avoid(address)
        @mutex.synchronize do
            @avoided[address] = Time.now + AVOID_SECONDS
            @expires = Time.at(0)
        end
    end

    def refresh
        @avoided.reject! { |_, deadline| Time.now >= deadline }
        addresses = @eureka.grpc_addresses(@name)
        @stubs = addresses.map { |a| [a, @stubs[a] || @stub_class.new(a, :this_channel_is_insecure)] }.to_h
        @expires = Time.now + CACHE_SECONDS
    rescue StandardError => e
        # Eureka is down: keep calling the last known instances
        @eureka.logger.warn("Eureka: #{e.message}, keeping #{@stubs.size} known instance(s) of #{@name}")
        @expires = Time.now + CACHE_SECONDS
    end
end

# Counts and logs each gRPC call with the correlation ID set by the gateway
class Metrics < GRPC::ServerInterceptor
    def self.correlation_id
        Thread.current[:correlation_id] || '-'
    end

    def initialize
        super
        @started = Time.now
        @mutex = Mutex.new
        @requests = {}
    end

    def request_response(request: nil, call: nil, method: nil)
        Thread.current[:correlation_id] = call.metadata['x-correlation-id']
        start = Time.now
        failed = true
        response = yield
        failed = false
        response
    ensure
        ms = ((Time.now - start) * 1000).round(1)
        record(method.name.to_s, ms, failed)
        $stdout.puts "#{method.name} #{failed ? 'ERROR' : 'OK'} #{ms}ms correlationId=#{Metrics.correlation_id}"
        $stdout.flush
        Thread.current[:correlation_id] = nil
    end

    def snapshot
        requests = @mutex.synchronize { @requests.transform_values(&:dup) }
        { uptimeSeconds: (Time.now - @started).round, requests: requests }
    end

    private

    def record(method, milliseconds, failed)
        @mutex.synchronize do
            stats = (@requests[method] ||= { count: 0, errors: 0, totalMs: 0 })
            stats[:count] += 1
            stats[:errors] += 1 if failed
            stats[:totalMs] = (stats[:totalMs] + milliseconds).round(1)
        end
    end
end

# Same role as Spring Boot Actuator: /health, /info and /metrics over HTTP
def serve_management(port, registration, metrics)
    server = WEBrick::HTTPServer.new(Port: port, AccessLog: [], Logger: WEBrick::Log.new($stderr, WEBrick::Log::WARN))
    json = lambda do |path, &body|
        server.mount_proc(path) do |_request, response|
            response['Content-Type'] = 'application/json'
            response.body = JSON.generate(body.call(response))
        end
    end
    json.call('/health') do |response|
        status = registration.healthy? ? 'UP' : 'DOWN'
        response.status = 503 if status == 'DOWN'
        { status: status, components: { db: { status: status } } }
    end
    json.call('/info') do
        { app: { name: registration.name, language: 'Ruby' }, instance: registration.instance_id }
    end
    json.call('/metrics') { metrics.snapshot }
    Thread.new { server.start }
end
