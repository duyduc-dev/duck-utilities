# free-claude-code, the LLM proxy the agent calls. Version pinned: bump FCC_VERSION on purpose.
FROM python:3.14-slim

ARG FCC_VERSION=6.19.71

RUN useradd --create-home --uid 10001 fcc \
    && pip install --no-cache-dir "free-claude-code==${FCC_VERSION}"

USER fcc
# Its settings, logs and provider logins live in ~/.fcc: mount a volume there.
ENV HOME=/home/fcc \
    HOST=0.0.0.0 \
    PORT=8082 \
    FCC_OPEN_BROWSER=false
RUN mkdir -p /home/fcc/.fcc
VOLUME /home/fcc/.fcc
EXPOSE 8082

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD python -c "import socket; socket.create_connection(('127.0.0.1', 8082), 3).close()"

CMD ["fcc-server"]
