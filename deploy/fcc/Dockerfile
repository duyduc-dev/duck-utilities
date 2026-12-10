# free-claude-code, the LLM proxy the agent calls. Version pinned: bump FCC_VERSION on purpose.
# free-claude-code requires this exact Python patch release (Requires-Python ==3.14.10): when you bump
# FCC_VERSION, check its Requires-Python and move this tag with it.
ARG PYTHON_VERSION=3.14.10
FROM python:${PYTHON_VERSION}-slim

ARG FCC_VERSION=6.19.71

RUN useradd --create-home --uid 10001 fcc \
    && pip install --no-cache-dir "free-claude-code==${FCC_VERSION}"

COPY --chmod=755 entrypoint.sh /usr/local/bin/fcc-entrypoint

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

ENTRYPOINT ["fcc-entrypoint"]
CMD ["fcc-server"]
