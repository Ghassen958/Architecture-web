package eureka

import (
	"log"
	"strings"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/resolver"
)

const (
	scheme       = "eureka"
	pollInterval = 5 * time.Second
	minInterval  = time.Second
)

func init() {
	resolver.Register(builder{})
}

// Target returns the address to dial: resolved through Eureka when it is
// configured, otherwise the fixed address.
func Target(service, fixedAddress string) string {
	if Enabled() {
		return scheme + ":///" + service
	}
	return fixedAddress
}

// RoundRobin spreads the calls over all the instances found
func RoundRobin() grpc.DialOption {
	return grpc.WithDefaultServiceConfig(`{"loadBalancingPolicy":"round_robin"}`)
}

type builder struct{}

func (builder) Scheme() string { return scheme }

func (builder) Build(target resolver.Target, cc resolver.ClientConn, _ resolver.BuildOptions) (resolver.Resolver, error) {
	r := &eurekaResolver{
		service: target.Endpoint,
		cc:      cc,
		now:     make(chan struct{}, 1),
		done:    make(chan struct{}),
	}
	go r.watch()
	return r, nil
}

// eurekaResolver is the client-side discovery: it asks Eureka for the
// instances and gRPC then calls them directly.
type eurekaResolver struct {
	service string
	cc      resolver.ClientConn
	now     chan struct{}
	done    chan struct{}
	last    string
}

func (r *eurekaResolver) watch() {
	for {
		r.resolve()
		select {
		case <-r.done:
			return
		case <-time.After(minInterval):
		}
		select {
		case <-r.done:
			return
		case <-r.now:
		case <-time.After(pollInterval - minInterval):
		}
	}
}

func (r *eurekaResolver) resolve() {
	addresses, err := grpcAddresses(r.service)
	if err != nil {
		// Eureka is down: gRPC keeps using the last known instances
		r.cc.ReportError(err)
		return
	}
	state := resolver.State{}
	for _, address := range addresses {
		state.Addresses = append(state.Addresses, resolver.Address{Addr: address})
	}
	if found := strings.Join(addresses, ", "); found != r.last {
		log.Printf("Eureka: %s -> [%s]", r.service, found)
		r.last = found
	}
	r.cc.UpdateState(state)
}

// ResolveNow is called by gRPC when a connection is lost
func (r *eurekaResolver) ResolveNow(resolver.ResolveNowOptions) {
	select {
	case r.now <- struct{}{}:
	default:
	}
}

func (r *eurekaResolver) Close() { close(r.done) }
