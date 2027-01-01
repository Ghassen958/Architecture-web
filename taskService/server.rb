# frozen_string_literal: true
this_dir = __dir__
lib_dir = File.join(this_dir, 'proto')
$LOAD_PATH.unshift(lib_dir) unless $LOAD_PATH.include?(lib_dir)

require 'rom'
require 'grpc'
require 'logger'
require 'dotenv/load'
require_relative 'eureka'
require_relative 'api/task_api'
require_relative 'proto/project/project_services_pb'
require_relative 'proto/user/user_services_pb'

configuration = ROM::Configuration.new(:sql, ENV['DB_URI'])
require_relative 'db/relations/tasks'
configuration.register_relation(Tasks)
DB_CONTAINER = ROM.container(configuration)

@logger = Logger.new(STDOUT)

def database_up?
    DB_CONTAINER.gateways[:default].connection.fetch('SELECT 1').first
    true
rescue StandardError
    false
end

# Found through Eureka on each call, or at a fixed address when EUREKA_URL is not set
def service_client(eureka, name, stub_class, address_variable)
    return DiscoveredStub.new(eureka, name, stub_class) if eureka.enabled?

    @logger.info("#{name}: fixed address #{ENV[address_variable]}")
    stub_class.new(ENV[address_variable], :this_channel_is_insecure)
end

def main
    address = ENV['HOST'] + ':' + ENV['PORT']
    metrics = Metrics.new
    s = GRPC::RpcServer.new(interceptors: [metrics])
    s.add_http2_port(address, :this_port_is_insecure)
    @logger.info("Server started at " + address)

    eureka = EurekaClient.new(ENV['EUREKA_URL'], @logger)
    project_client = service_client(eureka, 'project-service', DemoProject::ProjectSvc::Stub, 'PROJECT_ADDRESS')
    user_client = service_client(eureka, 'user-service', DemoUser::UserSvc::Stub, 'USER_ADDRESS')

    s.handle(TaskApi.new(DB_CONTAINER, project_client, user_client))

    http_port = (ENV['MANAGEMENT_PORT'] || 8053).to_i
    registration = Registration.new(eureka, 'task-service', ENV['PORT'].to_i, http_port, method(:database_up?))
    serve_management(http_port, registration, metrics)
    registration.start

    s.run_till_terminated_or_interrupted([1, 'int', 'SIGQUIT', 'SIGTERM'])
    registration.stop
end

main
