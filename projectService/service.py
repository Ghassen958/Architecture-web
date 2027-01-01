import logging
import os
import signal
import time
from concurrent import futures

import grpc
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import scoped_session, sessionmaker

import api
import eureka
import model
import proto.project_pb2_grpc as service

load_dotenv(verbose=True)

engine = create_engine(os.getenv("DB_URI"), echo=False, pool_pre_ping=True)
i = 0


def connect_db():
    global i
    if i > 10:
        quit()
    try:
        with engine.connect():
            pass
    except OperationalError:
        time.sleep(1)
        i = i + 1
        connect_db()


connect_db()
Session = sessionmaker(bind=engine)
session = scoped_session(Session)
Base = declarative_base()


def database_is_up():
    try:
        with engine.connect() as connection:
            connection.execute("SELECT 1")
        return True
    except Exception:
        return False


def serve():
    metrics = eureka.Metrics()
    server = grpc.server(futures.ThreadPoolExecutor(max_workers=10), interceptors=[metrics])
    address = os.getenv("HOST") + ":" + os.getenv("PORT")
    server.add_insecure_port(address)

    model.create_tables()

    service.add_ProjectSvcServicer_to_server(api.API(), server)

    server.start()
    logging.info("Server started at: http://" + address)

    http_port = int(os.getenv("MANAGEMENT_PORT", "8052"))
    registration = eureka.Registration("project-service", int(os.getenv("PORT")), http_port, database_is_up)
    eureka.serve_management(http_port, registration, metrics)
    registration.start()

    # Leave Eureka first so that no new call is sent here, then finish the current ones
    def shutdown(*_):
        registration.stop()
        server.stop(5)

    signal.signal(signal.SIGTERM, shutdown)
    server.wait_for_termination()


if __name__ == '__main__':
    logging.basicConfig(level=logging.INFO)
    serve()
