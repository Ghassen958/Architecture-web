export interface Account {
  id: string;
  name: string;
  email: string;
  token: string;
}
export interface Person {
  id: string;
  name: string;
  email: string;
}
export interface Tag {
  id: string;
  name: string;
  projectId: string;
}
export interface Project {
  id: string;
  name: string;
  tags?: Tag[];
}
export interface Task {
  id: string;
  name: string;
  userId: string;
  projectId: string;
  tagId: string;
  assignedUserId: string;
  status?: TaskStatus;
  project?: Project;
  tag?: Tag;
  assignedUser?: Person;
}
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export interface TaskInput {
  name: string;
  projectId: string;
  tagId: string;
  assignedUserId: string;
}
export interface TaskUpdate {
  taskId: string;
  tagId?: string;
  assignedUserId?: string;
  name?: string;
  status?: TaskStatus;
}
