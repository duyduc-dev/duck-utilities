"""Read-only server health for the admin page: GET /health, for the backend only.

It holds the Docker socket, which is root on the server, so it does nothing but these reads: no
other method or path, and only the containers of DuckUtils. No port is published.
"""

import hmac
import http.client
import json
import os
import shutil
import socket
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SECRET = os.environ.get("OPS_SECRET", "")
DOCKER_SOCKET = "/var/run/docker.sock"
CONTAINER_PREFIX = "duckutils-"
PORT = 8090


class DockerConnection(http.client.HTTPConnection):
    def __init__(self):
        super().__init__("docker", timeout=8)

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(DOCKER_SOCKET)


def docker_get(path):
    connection = DockerConnection()
    try:
        connection.request("GET", path)
        response = connection.getresponse()
        if response.status != 200:
            raise OSError(f"docker answered {response.status}")

        return json.loads(response.read())
    finally:
        connection.close()


def container_health(container):
    result = {
        "name": container["Names"][0].lstrip("/"),
        "state": container["State"],
        "memoryBytes": 0,
        "memoryLimitBytes": 0,
        "cpuPercent": 0.0,
    }
    if container["State"] != "running":
        return result

    # a container can stop between the list and this call: it is shown with no figures
    try:
        stats = docker_get(f"/containers/{container['Id']}/stats?stream=false")

        # the file cache is left out, as `docker stats` does
        memory = stats["memory_stats"]
        cache = memory.get("stats", {}).get("inactive_file", 0)
        result["memoryBytes"] = max(memory["usage"] - cache, 0)
        result["memoryLimitBytes"] = memory["limit"]

        cpu = stats["cpu_stats"]
        previous_cpu = stats["precpu_stats"]
        cpu_delta = cpu["cpu_usage"]["total_usage"] - previous_cpu["cpu_usage"]["total_usage"]
        system_delta = cpu.get("system_cpu_usage", 0) - previous_cpu.get("system_cpu_usage", 0)
        if system_delta > 0:
            result["cpuPercent"] = round(cpu_delta / system_delta * cpu.get("online_cpus", 1) * 100, 2)
    except (OSError, KeyError, ValueError):
        pass

    return result


def server_health():
    # /proc/meminfo in a container shows the figures of the server, in kB
    with open("/proc/meminfo", encoding="ascii") as file:
        meminfo = {line.split(":")[0]: int(line.split()[1]) * 1024 for line in file}

    # the file system of the container is on the server's disk
    disk = shutil.disk_usage("/")

    containers = [
        container
        for container in docker_get("/containers/json?all=true")
        if container["Names"][0].lstrip("/").startswith(CONTAINER_PREFIX)
    ]
    # each stats call takes about a second, so they run together
    with ThreadPoolExecutor(max_workers=8) as pool:
        figures = list(pool.map(container_health, containers))

    return {
        "memory": {
            "totalBytes": meminfo["MemTotal"],
            "availableBytes": meminfo["MemAvailable"],
            "swapTotalBytes": meminfo["SwapTotal"],
            "swapUsedBytes": meminfo["SwapTotal"] - meminfo["SwapFree"],
        },
        "cpus": os.cpu_count(),
        "disk": {
            "totalBytes": disk.total,
            "usedBytes": disk.used,
        },
        "containers": sorted(figures, key=lambda figure: figure["name"]),
    }


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        given = self.headers.get("X-Ops-Secret", "")
        if not SECRET or not hmac.compare_digest(given.encode(), SECRET.encode()):
            self.send_error(401)
            return

        if self.path != "/health":
            self.send_error(404)
            return

        try:
            body = json.dumps(server_health()).encode()
        except (OSError, KeyError, ValueError) as error:
            self.log_error("health failed: %s", error)
            self.send_error(503)
            return

        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
