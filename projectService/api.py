import logging
import grpc
from functools import wraps
from sqlalchemy.exc import IntegrityError
import proto.project_pb2 as message
import proto.project_pb2_grpc as service
from model import Project, Tag
from datetime import date
from service import session


def db_request(method):
    @wraps(method)
    def wrapped(*args, **kwargs):
        try:
            return method(*args, **kwargs)
        except Exception:
            session.rollback()
            raise
        finally:
            session.remove()
    return wrapped


class API(service.ProjectSvcServicer):
    def _project(self, request, context):
        project = session.query(Project).filter_by(id=request.project_id, user_id=request.user_id).first()
        if project is None:
            context.abort(grpc.StatusCode.NOT_FOUND, "Project not found")
        return project

    def _tag(self, request, context):
        self._project(request, context)
        tag = session.query(Tag).filter_by(id=request.tag_id, project_id=request.project_id).first()
        if tag is None:
            context.abort(grpc.StatusCode.NOT_FOUND, "Tag not found")
        return tag

    def _rename(self, obj, name, context):
        name = name.strip()
        if not name or len(name) > 50:
            context.abort(grpc.StatusCode.INVALID_ARGUMENT, "Name must contain 1 to 50 characters")
        obj.name = name
        try:
            session.commit()
        except IntegrityError:
            session.rollback()
            context.abort(grpc.StatusCode.ALREADY_EXISTS, "Name already exists")

    @db_request
    def updateProject(self, request, context):
        project = self._project(request, context)
        self._rename(project, request.name, context)
        return message.ProjectResponse(id=str(project.id), name=project.name)

    @db_request
    def deleteProject(self, request, context):
        project = self._project(request, context)
        result = message.ProjectResponse(id=str(project.id), name=project.name)
        session.query(Tag).filter_by(project_id=project.id).delete(synchronize_session=False)
        session.delete(project)
        session.commit()
        return result

    @db_request
    def updateTag(self, request, context):
        tag = self._tag(request, context)
        self._rename(tag, request.name, context)
        return message.TagResponse(id=str(tag.id), name=tag.name, project_id=str(tag.project_id))

    @db_request
    def deleteTag(self, request, context):
        tag = self._tag(request, context)
        result = message.TagResponse(id=str(tag.id), name=tag.name, project_id=str(tag.project_id))
        session.delete(tag)
        session.commit()
        return result

    @db_request
    def createProject(self, request, context):
        project = Project(name=request.name, user_id=request.user_id, created_at=date.today())
        session.add(project)
        session.commit()

        db_project = session.query(Project).filter_by(name=request.name).first()
        return message.ProjectResponse(id=str(db_project.id), name=db_project.name)

    @db_request
    def createTag(self, request, context):
        db_project = session.query(Project).filter_by(id=request.project_id).first()
        tag = Tag(name=request.name, project_id=db_project.id, user_id=request.user_id, created_at=date.today())
        session.add(tag)
        session.commit()

        db_tag = session.query(Tag).filter_by(name=request.name, project_id=request.project_id).first()
        return message.TagResponse(id=str(db_tag.id), name=db_tag.name, project_id=str(db_tag.project_id))

    @db_request
    def getProject(self, request, context):
        db_project = session.query(Project).filter_by(id=request.project_id).first()
        db_tags = session.query(Tag).filter_by(project_id=request.project_id).all()

        list_tags_resp = []
        for tag in db_tags:
            tag_message = message.TagResponse(id=str(tag.id), name=tag.name, project_id=str(tag.project_id))
            list_tags_resp.append(tag_message)

        project = message.ProjectResponse(id=str(db_project.id), name=db_project.name, tags=list_tags_resp)
        return project
