FROM golang:1.15
WORKDIR /src/apiService
COPY apiService/ /src/apiService/
COPY protos/ /src/protos/
RUN go mod edit -replace=github.com/Joker666/microservice-demo/protos=/src/protos \
    && GO111MODULE=on go build -mod=mod -o /usr/local/bin/apiService .
ENTRYPOINT ["apiService"]
