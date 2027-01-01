// Package eureka registers a process with Eureka and finds other services,
// using the REST API of the Eureka server.
package eureka

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"io/ioutil"
	"log"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

type port struct {
	Number  int    `json:"$"`
	Enabled string `json:"@enabled"`
}

type leaseInfo struct {
	RenewalInterval int `json:"renewalIntervalInSecs"`
	Duration        int `json:"durationInSecs"`
}

type dataCenterInfo struct {
	Class string `json:"@class"`
	Name  string `json:"name"`
}

type instance struct {
	InstanceID     string            `json:"instanceId"`
	App            string            `json:"app"`
	VipAddress     string            `json:"vipAddress"`
	HostName       string            `json:"hostName"`
	IPAddr         string            `json:"ipAddr"`
	Status         string            `json:"status"`
	Port           port              `json:"port"`
	HomePageURL    string            `json:"homePageUrl"`
	StatusPageURL  string            `json:"statusPageUrl"`
	HealthCheckURL string            `json:"healthCheckUrl"`
	Metadata       map[string]string `json:"metadata"`
	LeaseInfo      leaseInfo         `json:"leaseInfo"`
	DataCenterInfo dataCenterInfo    `json:"dataCenterInfo"`
}

var httpClient = &http.Client{Timeout: 3 * time.Second}

func serverURL() string {
	return strings.TrimSuffix(os.Getenv("EUREKA_URL"), "/")
}

// Enabled tells whether an Eureka server is configured
func Enabled() bool {
	return serverURL() != ""
}

func call(method, path string, body interface{}) (int, []byte, error) {
	var payload io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return 0, nil, err
		}
		payload = bytes.NewReader(encoded)
	}
	req, err := http.NewRequest(method, serverURL()+path, payload)
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/json")
	resp, err := httpClient.Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer resp.Body.Close()
	content, err := ioutil.ReadAll(resp.Body)
	return resp.StatusCode, content, err
}

// grpcAddresses returns the gRPC addresses of the instances that are UP
func grpcAddresses(service string) ([]string, error) {
	code, content, err := call(http.MethodGet, "/apps/"+strings.ToUpper(service), nil)
	if err != nil {
		return nil, err
	}
	if code == http.StatusNotFound {
		return nil, nil
	}
	if code != http.StatusOK {
		return nil, fmt.Errorf("eureka: GET %s: HTTP %d", service, code)
	}
	var found struct {
		Application struct {
			Instance []struct {
				IPAddr   string            `json:"ipAddr"`
				Status   string            `json:"status"`
				Metadata map[string]string `json:"metadata"`
			} `json:"instance"`
		} `json:"application"`
	}
	if err := json.Unmarshal(content, &found); err != nil {
		return nil, err
	}
	var addresses []string
	for _, i := range found.Application.Instance {
		if i.Status == "UP" && i.Metadata["gRPC_port"] != "" {
			addresses = append(addresses, net.JoinHostPort(i.IPAddr, i.Metadata["gRPC_port"]))
		}
	}
	return addresses, nil
}

// Registration keeps one instance registered: POST to register, PUT as
// heartbeat, DELETE when stopping.
type Registration struct {
	name       string
	instance   instance
	registered bool
	stop       chan struct{}
	done       chan struct{}
	once       sync.Once
}

// NewRegistration describes this process. grpcPort is empty for a plain HTTP service.
func NewRegistration(name, httpPort, grpcPort string) (*Registration, error) {
	number, err := strconv.Atoi(httpPort)
	if err != nil {
		return nil, fmt.Errorf("invalid HTTP port %q", httpPort)
	}
	ip := localIP()
	base := "http://" + net.JoinHostPort(ip, httpPort)
	metadata := map[string]string{"language": "Go"}
	if grpcPort != "" {
		metadata["gRPC_port"] = grpcPort
	}
	return &Registration{
		name: name,
		stop: make(chan struct{}),
		done: make(chan struct{}),
		instance: instance{
			InstanceID:     ip + ":" + name + ":" + httpPort,
			App:            strings.ToUpper(name),
			VipAddress:     name,
			HostName:       ip,
			IPAddr:         ip,
			Status:         "UP",
			Port:           port{Number: number, Enabled: "true"},
			HomePageURL:    base + "/info",
			StatusPageURL:  base + "/info",
			HealthCheckURL: base + "/health",
			Metadata:       metadata,
			LeaseInfo: leaseInfo{
				RenewalInterval: seconds("EUREKA_HEARTBEAT_SECONDS", 30),
				Duration:        seconds("EUREKA_LEASE_SECONDS", 90),
			},
			DataCenterInfo: dataCenterInfo{
				Class: "com.netflix.appinfo.InstanceInfo$DefaultDataCenterInfo",
				Name:  "MyOwn",
			},
		},
	}, nil
}

// Start registers in the background and sends the heartbeats
func (r *Registration) Start() {
	if !Enabled() {
		log.Println("EUREKA_URL is not set: running without Eureka")
		close(r.done)
		return
	}
	go func() {
		defer close(r.done)
		for {
			delay := time.Duration(r.instance.LeaseInfo.RenewalInterval) * time.Second
			if err := r.beat(); err != nil {
				log.Println("Eureka:", err)
				r.registered = false
				delay = 5 * time.Second
			}
			select {
			case <-r.stop:
				return
			case <-time.After(delay):
			}
		}
	}()
}

// Stop removes the instance from Eureka so that it receives no new calls
func (r *Registration) Stop() {
	r.once.Do(func() {
		close(r.stop)
		// A heartbeat in progress could register the instance again after the DELETE
		<-r.done
		if !Enabled() {
			return
		}
		if _, _, err := call(http.MethodDelete, r.path(), nil); err != nil {
			log.Println("Eureka: deregistration failed:", err)
			return
		}
		log.Println("Eureka:", r.instance.InstanceID, "deregistered")
	})
}

func (r *Registration) path() string {
	return "/apps/" + r.instance.App + "/" + r.instance.InstanceID
}

func (r *Registration) beat() error {
	if r.registered {
		code, _, err := call(http.MethodPut, r.path(), nil)
		if err != nil || code == http.StatusOK {
			return err
		}
		// 404: Eureka restarted or evicted this instance, so register again
		if code != http.StatusNotFound {
			return fmt.Errorf("heartbeat: HTTP %d", code)
		}
	}
	body := map[string]interface{}{"instance": r.instance}
	code, _, err := call(http.MethodPost, "/apps/"+r.instance.App, body)
	if err != nil {
		return err
	}
	if code != http.StatusNoContent {
		return fmt.Errorf("registration: HTTP %d", code)
	}
	r.registered = true
	log.Println("Eureka:", r.instance.InstanceID, "registered")
	return nil
}

func seconds(variable string, fallback int) int {
	if value, err := strconv.Atoi(os.Getenv(variable)); err == nil && value > 0 {
		return value
	}
	return fallback
}

func localIP() string {
	addresses, err := net.InterfaceAddrs()
	if err == nil {
		for _, address := range addresses {
			if ip, ok := address.(*net.IPNet); ok && !ip.IP.IsLoopback() && ip.IP.To4() != nil {
				return ip.IP.String()
			}
		}
	}
	return "127.0.0.1"
}
