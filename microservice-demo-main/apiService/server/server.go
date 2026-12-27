package server

import (
	"context"
	"log"

	"github.com/Joker666/microservice-demo/apiService/interceptor"
	"github.com/Joker666/microservice-demo/protos/task"

	pb "github.com/Joker666/microservice-demo/protos/api"
	"github.com/Joker666/microservice-demo/protos/project"
	"github.com/Joker666/microservice-demo/protos/user"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// Server holds necessary values for server
type Server struct {
	userSvcClient    user.UserSvcClient
	projectSvcClient project.ProjectSvcClient
	taskSvcClient    task.TaskSvcClient
	pb.UnimplementedAPIServer
}

func (s *Server) UpdateProject(ctx context.Context, in *project.UpdateProjectRequest) (*project.ProjectResponse, error) {
	id, err := interceptor.GetUserID(ctx)
	if err != nil { return nil, err }
	in.UserId = id
	return s.projectSvcClient.UpdateProject(ctx, in)
}

func (s *Server) DeleteProject(ctx context.Context, in *project.DeleteProjectRequest) (*project.ProjectResponse, error) {
	id, err := interceptor.GetUserID(ctx)
	if err != nil { return nil, err }
	tasks, err := s.taskSvcClient.ListTasks(ctx, &task.ListTasksRequest{ProjectId: in.ProjectId})
	if err != nil { return nil, err }
	if len(tasks.Tasks) != 0 { return nil, status.Error(codes.FailedPrecondition, "Delete project tasks first") }
	in.UserId = id
	return s.projectSvcClient.DeleteProject(ctx, in)
}

func (s *Server) UpdateTag(ctx context.Context, in *project.UpdateTagRequest) (*project.TagResponse, error) {
	id, err := interceptor.GetUserID(ctx)
	if err != nil { return nil, err }
	in.UserId = id
	return s.projectSvcClient.UpdateTag(ctx, in)
}

func (s *Server) DeleteTag(ctx context.Context, in *project.DeleteTagRequest) (*project.TagResponse, error) {
	id, err := interceptor.GetUserID(ctx)
	if err != nil { return nil, err }
	tasks, err := s.taskSvcClient.ListTasks(ctx, &task.ListTasksRequest{ProjectId: in.ProjectId, TagId: in.TagId})
	if err != nil { return nil, err }
	if len(tasks.Tasks) != 0 { return nil, status.Error(codes.FailedPrecondition, "Tag is used by tasks") }
	in.UserId = id
	return s.projectSvcClient.DeleteTag(ctx, in)
}

func (s *Server) DeleteTask(ctx context.Context, in *task.DeleteTaskRequest) (*task.TaskResponse, error) {
	id, err := interceptor.GetUserID(ctx)
	if err != nil { return nil, err }
	in.UserId = id
	return s.taskSvcClient.DeleteTask(ctx, in)
}

// New returns new instance of Server
func New(userServiceClient user.UserSvcClient, projectServiceClient project.ProjectSvcClient, taskServiceClient task.TaskSvcClient) *Server {
	s := &Server{
		userSvcClient:          userServiceClient,
		projectSvcClient:       projectServiceClient,
		taskSvcClient:          taskServiceClient,
		UnimplementedAPIServer: pb.UnimplementedAPIServer{},
	}
	return s
}

// RegisterUser directs to user service register method
func (s *Server) RegisterUser(ctx context.Context, in *user.RegisterRequest) (*user.UserResponse, error) {
	return s.userSvcClient.Register(ctx, in)
}

// CreateProject creates project for user
func (s *Server) CreateProject(ctx context.Context, in *project.CreateProjectRequest) (*project.ProjectResponse, error) {
	resp := &project.ProjectResponse{}
	userID, err := interceptor.GetUserID(ctx)
	if err != nil {
		log.Println("Api: CreateProject", "failed to get user ID", err.Error())
		return resp, err
	}
	in.UserId = userID
	return s.projectSvcClient.CreateProject(ctx, in)
}

// CreateTag forwards tag creation to the project service.
func (s *Server) CreateTag(ctx context.Context, in *project.CreateTagRequest) (*project.TagResponse, error) {
	userID, err := interceptor.GetUserID(ctx)
	if err != nil {
		return nil, err
	}
	in.UserId = userID
	return s.projectSvcClient.CreateTag(ctx, in)
}

// CreateTask creates task
func (s *Server) CreateTask(ctx context.Context, in *task.CreateTaskRequest) (*task.TaskResponse, error) {
	resp := &task.TaskResponse{}
	userID, err := interceptor.GetUserID(ctx)
	if err != nil {
		log.Println("Api: CreateProject", "failed to get user ID", err.Error())
		return resp, err
	}
	in.UserId = userID
	return s.taskSvcClient.CreateTask(ctx, in)
}

// UpdateTask forwards task status changes to the task service.
func (s *Server) UpdateTask(ctx context.Context, in *task.UpdateTaskRequest) (*task.TaskResponse, error) {
	userID, err := interceptor.GetUserID(ctx)
	if err != nil {
		return nil, err
	}
	in.UserId = userID
	return s.taskSvcClient.UpdateTask(ctx, in)
}

// LoginUser directs to user service register method
func (s *Server) LoginUser(ctx context.Context, in *user.LoginRequest) (*user.UserResponse, error) {
	return s.userSvcClient.Login(ctx, in)
}

// GetProject gets detail about projects
func (s *Server) GetProject(ctx context.Context, in *project.GetProjectRequest) (*project.ProjectResponse, error) {
	resp := &project.ProjectResponse{}
	userID, err := interceptor.GetUserID(ctx)
	if err != nil {
		log.Println("Api: CreateProject", "failed to get user ID", err.Error())
		return resp, err
	}
	in.UserId = userID
	return s.projectSvcClient.GetProject(ctx, in)
}

func (s *Server) ListTasks(ctx context.Context, in *task.ListTasksRequest) (*task.ListTasksResponse, error) {
	resp := &task.ListTasksResponse{}
	_, err := interceptor.GetUserID(ctx)
	if err != nil {
		log.Println("Api: CreateProject", "failed to get user ID", err.Error())
		return resp, err
	}
	return s.taskSvcClient.ListTasks(ctx, in)
}
