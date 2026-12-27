from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import scoped_session, sessionmaker
import sys
import types

engine = create_engine("sqlite:///:memory:")
service = types.ModuleType("service")
service.Base = declarative_base()
service.engine = engine
service.session = None
sys.modules["service"] = service
import api
import model
from proto import project_pb2 as messages

service.Base.metadata.create_all(engine)
session = scoped_session(sessionmaker(bind=engine))
api.session = session

class Context:
    def abort(self, code, message):
        raise RuntimeError(message)

ctx = Context()
handler = api.API()
project = handler.createProject(messages.CreateProjectRequest(user_id="test", name="Project A"), ctx)
tag = handler.createTag(messages.CreateTagRequest(user_id="test", project_id=project.id, name="Tag A"), ctx)
try:
    handler.createTag(messages.CreateTagRequest(user_id="test", project_id=project.id, name="Tag A"), ctx)
except IntegrityError:
    pass
else:
    raise AssertionError("Duplicate tag unexpectedly accepted")
assert handler.getProject(messages.GetProjectRequest(user_id="test", project_id=project.id), ctx).id == project.id
updated = handler.updateProject(messages.UpdateProjectRequest(user_id="test", project_id=project.id, name="Project B"), ctx)
assert updated.name == "Project B"
updated_tag = handler.updateTag(messages.UpdateTagRequest(user_id="test", project_id=project.id, tag_id=tag.id, name="Tag B"), ctx)
assert updated_tag.name == "Tag B"
handler.deleteTag(messages.DeleteTagRequest(user_id="test", project_id=project.id, tag_id=tag.id), ctx)
assert session.query(model.Tag).count() == 0
handler.deleteProject(messages.DeleteProjectRequest(user_id="test", project_id=project.id), ctx)
assert session.query(model.Project).count() == 0
print("Project and tag CRUD passed in memory")
