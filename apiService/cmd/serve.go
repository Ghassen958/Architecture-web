package cmd

import (
	"github.com/Joker666/microservice-demo/apiService/eureka"
	"github.com/Joker666/microservice-demo/apiService/interceptor"
	"github.com/Joker666/microservice-demo/apiService/server"
	pb "github.com/Joker666/microservice-demo/protos/api"
	"github.com/Joker666/microservice-demo/protos/project"
	"github.com/Joker666/microservice-demo/protos/task"
	"github.com/Joker666/microservice-demo/protos/user"
	grpc_middleware "github.com/grpc-ecosystem/go-grpc-middleware"

	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"

	"github.com/joho/godotenv"
	"github.com/spf13/cobra"
	"google.golang.org/grpc"
)

// srvCmd is the serve sub command to start the api server
var srvCmd = &cobra.Command{
	Use:   "serve",
	Short: "serve serves the api server",
	RunE:  serve,
}

func init() {
	//
}

func serve(cmd *cobra.Command, args []string) error {
	err := godotenv.Load()
	if err != nil {
		log.Fatal("Error loading .env file")
	}

	port := ":" + os.Getenv("PORT")
	lis, err := net.Listen("tcp", port)
	if err != nil {
		log.Fatalf("failed to listen: %v", err)
	}

	userAddress := eureka.Target("user-service", os.Getenv("USER_ADDRESS"))
	log.Println("Connecting to user service on " + userAddress)
	userConn, err := grpc.Dial(userAddress, grpc.WithInsecure(), grpc.WithBlock(), eureka.RoundRobin())
	if err != nil {
		log.Fatalf("did not connect: %v", err)
	}
	defer userConn.Close()
	userSvcClient := user.NewUserSvcClient(userConn)

	projectAddress := eureka.Target("project-service", os.Getenv("PROJECT_ADDRESS"))
	log.Println("Connecting to project service on " + projectAddress)
	projectConn, err := grpc.Dial(projectAddress, grpc.WithInsecure(), grpc.WithBlock(), eureka.RoundRobin())
	if err != nil {
		log.Fatalf("did not connect: %v", err)
	}
	defer projectConn.Close()
	projectSvcClient := project.NewProjectSvcClient(projectConn)

	taskAddress := eureka.Target("task-service", os.Getenv("TASK_ADDRESS"))
	log.Println("Connecting to task service on " + taskAddress)
	taskConn, err := grpc.Dial(taskAddress, grpc.WithInsecure(), grpc.WithBlock(), eureka.RoundRobin())
	if err != nil {
		log.Fatalf("did not connect: %v", err)
	}
	defer projectConn.Close()
	taskSvcClient := task.NewTaskSvcClient(taskConn)

	metrics := eureka.NewMetrics()
	unaryInterceptors := []grpc.UnaryServerInterceptor{
		metrics.UnaryObserve,
		interceptor.UnaryAuthenticate(userSvcClient),
	}
	s := grpc.NewServer(grpc.UnaryInterceptor(grpc_middleware.ChainUnaryServer(unaryInterceptors...)))
	pb.RegisterAPIServer(s, server.New(userSvcClient, projectSvcClient, taskSvcClient))

	managementPort := os.Getenv("MANAGEMENT_PORT")
	if managementPort == "" {
		managementPort = "8059"
	}
	registration, err := eureka.NewRegistration("api-service", managementPort, os.Getenv("PORT"))
	if err != nil {
		return err
	}
	mux := http.NewServeMux()
	eureka.AddManagement(mux, registration, metrics)
	go func() {
		log.Println("management server:", http.ListenAndServe(":"+managementPort, mux))
	}()
	registration.Start()

	// Leave Eureka first so that no new call is sent here, then finish the current ones
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		signals := make(chan os.Signal, 1)
		signal.Notify(signals, syscall.SIGTERM, os.Interrupt)
		<-signals
		registration.Stop()
		s.GracefulStop()
	}()

	log.Println("Starting GRPC server at: " + port)
	if err := s.Serve(lis); err != nil {
		log.Fatalf("failed to serve: %v", err)
	}
	<-stopped
	return nil
}
