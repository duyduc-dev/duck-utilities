#!/bin/bash
# Start free-claude-code server for local development

set -e

echo "Starting free-claude-code server..."

# Check if Docker is running
if ! docker info >/dev/null 2>&1; then
    echo "Error: Docker is not running. Please start Docker first."
    exit 1
fi

# Check if the image exists, pull if not
if ! docker image inspect ghcr.io/alishahryar1/free-claude-code:latest >/dev/null 2>&1; then
    echo "Pulling free-claude-code image..."
    docker pull ghcr.io/alishahryar1/free-claude-code:latest
fi

# Stop any existing container
docker stop duckutils-free-claude-code 2>/dev/null || true
docker rm duckutils-free-claude-code 2>/dev/null || true

# Start the server
docker run -d \
    --name duckutils-free-claude-code \
    -p 8082:8082 \
    -e PORT=8082 \
    -e HOST=0.0.0.0 \
    -e PROXY_AUTH_TOKEN=free-claude-code \
    -e ANTHROPIC_API_KEY="${ANTHROPIC_API_KEY:-}" \
    -e OPENAI_API_KEY="${OPENAI_API_KEY:-}" \
    -e GOOGLE_API_KEY="${GOOGLE_API_KEY:-}" \
    -v free_claude_code_data:/home/app/.free-claude-code \
    ghcr.io/alishahryar1/free-claude-code:latest

echo "Waiting for server to be healthy..."
sleep 5

# Wait for health check
for i in {1..30}; do
    if curl -sf http://localhost:8082/v1/models >/dev/null 2>&1; then
        echo "✓ free-claude-code server is running on http://localhost:8082"
        echo ""
        echo "Available endpoints:"
        echo "  - OpenAI Chat Completions: POST http://localhost:8082/v1/chat/completions"
        echo "  - OpenAI Models: GET http://localhost:8082/v1/models"
        echo "  - Anthropic Messages: POST http://localhost:8082/v1/messages"
        echo ""
        echo "To configure providers, visit the Admin UI at http://localhost:8082/admin"
        exit 0
    fi
    echo "Waiting... ($i/30)"
    sleep 2
done

echo "Error: Server failed to start within 60 seconds"
docker logs duckutils-free-claude-code
exit 1