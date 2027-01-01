package eureka

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/metadata"
)

// CorrelationHeader identifies one client request in the logs of every service
const CorrelationHeader = "x-correlation-id"

type stats struct {
	Count   int     `json:"count"`
	Errors  int     `json:"errors"`
	TotalMs float64 `json:"totalMs"`
}

// Metrics counts the calls handled by this process
type Metrics struct {
	started  time.Time
	mutex    sync.Mutex
	requests map[string]stats
}

// NewMetrics returns empty metrics
func NewMetrics() *Metrics {
	return &Metrics{started: time.Now(), requests: map[string]stats{}}
}

// Record adds one call
func (m *Metrics) Record(method string, duration time.Duration, failed bool) {
	m.mutex.Lock()
	defer m.mutex.Unlock()
	s := m.requests[method]
	s.Count++
	if failed {
		s.Errors++
	}
	s.TotalMs += float64(duration.Milliseconds())
	m.requests[method] = s
}

// UnaryObserve records and logs each gRPC call, and passes the correlation ID
// on to the services called while handling it.
func (m *Metrics) UnaryObserve(ctx context.Context, req interface{}, info *grpc.UnaryServerInfo, handler grpc.UnaryHandler) (interface{}, error) {
	id := "-"
	if md, ok := metadata.FromIncomingContext(ctx); ok && len(md[CorrelationHeader]) > 0 {
		id = md[CorrelationHeader][0]
		ctx = metadata.AppendToOutgoingContext(ctx, CorrelationHeader, id)
	}
	start := time.Now()
	resp, err := handler(ctx, req)
	method := info.FullMethod[strings.LastIndex(info.FullMethod, "/")+1:]
	m.Record(method, time.Since(start), err != nil)
	result := "OK"
	if err != nil {
		result = "ERROR"
	}
	log.Printf("%s %s %dms correlationId=%s", method, result, time.Since(start).Milliseconds(), id)
	return resp, err
}

// AddManagement plays the role of Spring Boot Actuator: /health, /info and /metrics
func AddManagement(mux *http.ServeMux, r *Registration, m *Metrics) {
	mux.HandleFunc("/health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, map[string]string{"status": "UP"})
	})
	mux.HandleFunc("/info", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, map[string]interface{}{
			"app":      map[string]string{"name": r.name, "language": "Go"},
			"instance": r.instance.InstanceID,
		})
	})
	mux.HandleFunc("/metrics", func(w http.ResponseWriter, _ *http.Request) {
		m.mutex.Lock()
		defer m.mutex.Unlock()
		writeJSON(w, map[string]interface{}{
			"uptimeSeconds": int(time.Since(m.started).Seconds()),
			"requests":      m.requests,
		})
	})
}

func writeJSON(w http.ResponseWriter, body interface{}) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(body); err != nil {
		log.Println("management:", err)
	}
}
