# syntax=docker/dockerfile:1
# Production image of the backend. Build context: duckutils-be/
#   docker build -t duckutils-be duckutils-be

# ---- Build: the whole multi-module project -------------------------------------------------------------
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build

# 1. Only the poms: this layer (and the dependency download below) is rebuilt when a pom changes, not for code
COPY pom.xml ./
COPY common-module/pom.xml common-module/
COPY db-module/pom.xml db-module/
COPY user-management-module/pom.xml user-management-module/
COPY storage-module/pom.xml storage-module/
COPY feature-flag-module/pom.xml feature-flag-module/
COPY agent-module/pom.xml agent-module/
COPY core-module/pom.xml core-module/
# Packaging the empty modules downloads every dependency and plugin (the jar of the app itself is not built yet)
RUN mvn -B -q clean package -DskipTests -Dspring-boot.repackage.skip=true

# 2. The sources: tests are skipped here, run them in CI
COPY common-module/src common-module/src
COPY db-module/src db-module/src
COPY user-management-module/src user-management-module/src
COPY storage-module/src storage-module/src
COPY feature-flag-module/src feature-flag-module/src
COPY agent-module/src agent-module/src
COPY core-module/src core-module/src
RUN mvn -B -q clean package -DskipTests -pl core-module -am \
 && mv core-module/target/core-module-*.jar app.jar \
 # Split the jar in layers (dependencies change rarely), so a push only sends what changed
 && java -Djarmode=tools -jar app.jar extract --layers --destination extracted

# ---- Runtime --------------------------------------------------------------------------------------------
FROM eclipse-temurin:21-jre-alpine

# A user without a login shell; the id is fixed so that a mounted volume can be given to it
RUN addgroup -S -g 10001 app && adduser -S -u 10001 -G app -h /app -s /sbin/nologin app \
 && mkdir -p /data/storage && chown -R app:app /data /app

WORKDIR /app
COPY --from=build --chown=app:app /build/extracted/dependencies/ ./
COPY --from=build --chown=app:app /build/extracted/spring-boot-loader/ ./
COPY --from=build --chown=app:app /build/extracted/snapshot-dependencies/ ./
COPY --from=build --chown=app:app /build/extracted/application/ ./

# Settings for production (INFO logs, no API docs); real environment variables still win
ENV SPRING_PROFILES_ACTIVE=prod \
    SERVER_PORT=8080 \
    STORAGE_ROOT_PATH=/data/storage \
    # Small machine: half of the container's memory for the heap, one GC thread, small thread stacks.
    # Replace the whole value with the JAVA_OPTS environment variable.
    JAVA_OPTS="-XX:MaxRAMPercentage=50 -XX:+UseSerialGC -Xss512k -XX:+ExitOnOutOfMemoryError"

# The uploaded files
VOLUME /data/storage

USER app
EXPOSE 8080

# /actuator/health is the only actuator path open without a login; busybox wget comes with the base image
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
    CMD wget -q -O /dev/null "http://127.0.0.1:${SERVER_PORT}/actuator/health" || exit 1

# exec: the JVM is process 1 and gets the stop signal; $JAVA_OPTS is split by the shell on purpose
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]
