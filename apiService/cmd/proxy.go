package cmd

import (
	"github.com/Joker666/microservice-demo/apiService/eureka"
	gw "github.com/Joker666/microservice-demo/protos/api"
	"github.com/joho/godotenv"
	"log"
	"os"

	"context"
	"encoding/json"
	"github.com/grpc-ecosystem/grpc-gateway/v2/runtime"
	"github.com/spf13/cobra"
	"google.golang.org/grpc"
	"io/ioutil"
	"net/http"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

// proxyCmd is the serve sub command to start the api server
var proxyCmd = &cobra.Command{
	Use:   "proxy",
	Short: "proxy tests the api server",
	RunE:  proxy,
}

func init() {
	//
}

func proxy(cmd *cobra.Command, args []string) error {
	ctx := context.Background()
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	err := godotenv.Load()
	if err != nil {
		log.Fatal("Error loading .env file")
	}

	// Register gRPC server endpoint
	// Note: Make sure the gRPC server is running properly and accessible
	mux := http.NewServeMux()
	g, err := newGateway(ctx)
	if err != nil {
		return err
	}
	mux.Handle("/", g)

	mux.HandleFunc("/swagger.json", serveSwagger)
	fs := http.FileServer(http.Dir("www/swagger-ui"))
	mux.Handle("/swagger-ui/", http.StripPrefix("/swagger-ui", fs))

	proxyPort := ":" + os.Getenv("PROXY_PORT")
	metrics := eureka.NewMetrics()
	registration, err := eureka.NewRegistration("api-proxy", os.Getenv("PROXY_PORT"), "")
	if err != nil {
		return err
	}
	eureka.AddManagement(mux, registration, metrics)
	registration.Start()

	srv := &http.Server{Addr: proxyPort, Handler: count(metrics, mux)}
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		signals := make(chan os.Signal, 1)
		signal.Notify(signals, syscall.SIGTERM, os.Interrupt)
		<-signals
		registration.Stop()
		timeout, done := context.WithTimeout(context.Background(), 5*time.Second)
		defer done()
		if err := srv.Shutdown(timeout); err != nil {
			log.Println("shutdown:", err)
		}
	}()

	log.Println("Starting proxy server at " + proxyPort)
	// Start HTTP server (and proxy calls to gRPC server endpoint)
	if err := srv.ListenAndServe(); err != http.ErrServerClosed {
		return err
	}
	<-stopped
	return nil
}

func newGateway(ctx context.Context) (http.Handler, error) {
	endpoint := eureka.Target("api-service", os.Getenv("HOST")+":"+os.Getenv("PORT"))
	mux := runtime.NewServeMux(runtime.WithIncomingHeaderMatcher(forwardHeader))
	opts := []grpc.DialOption{grpc.WithInsecure(), eureka.RoundRobin()}
	err := gw.RegisterAPIHandlerFromEndpoint(ctx, mux, endpoint, opts)
	if err != nil {
		return nil, err
	}
	return mux, nil
}

// forwardHeader also turns the correlation ID set by the gateway into gRPC metadata
func forwardHeader(name string) (string, bool) {
	if strings.EqualFold(name, eureka.CorrelationHeader) {
		return eureka.CorrelationHeader, true
	}
	return runtime.DefaultHeaderMatcher(name)
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (r *statusRecorder) WriteHeader(status int) {
	r.status = status
	r.ResponseWriter.WriteHeader(status)
}

// count records the application calls by HTTP method
func count(metrics *eureka.Metrics, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/v1/") {
			next.ServeHTTP(w, r)
			return
		}
		start := time.Now()
		recorder := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(recorder, r)
		metrics.Record(r.Method, time.Since(start), recorder.status >= 400)
	})
}

// serveSwagger adds the JWT header to the generated file, so that Swagger UI
// shows an "Authorize" button. build.sh overwrites the file itself.
func serveSwagger(w http.ResponseWriter, _ *http.Request) {
	content, err := ioutil.ReadFile("www/api.swagger.json")
	var doc map[string]interface{}
	if err == nil {
		err = json.Unmarshal(content, &doc)
	}
	if err != nil {
		log.Println("swagger:", err)
		http.Error(w, "API documentation unavailable", http.StatusInternalServerError)
		return
	}
	doc["info"] = map[string]string{"title": "Microservice demo API", "version": "1.0"}
	doc["securityDefinitions"] = map[string]interface{}{"jwt": map[string]string{
		"type": "apiKey", "name": "Authorization", "in": "header",
		"description": "Bearer <token returned by login>",
	}}
	doc["security"] = []map[string][]string{{"jwt": {}}}
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(doc); err != nil {
		log.Println("swagger:", err)
	}
}
