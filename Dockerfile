# GameLarp in one container: Node builds the React site, Maven packs it into the Spring Boot jar,
# and the jar runs on a small Java 21 runtime. Render builds this file (see render.yaml and the
# README, "Put it online"). GitHub Actions builds and tests it too (.github/workflows/ci.yml).

# ---- 1. The React site -------------------------------------------------------------------------
FROM node:24-bookworm-slim AS site
WORKDIR /build
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json ./
COPY public public
COPY src src
# vite.config.ts uses it.
COPY scripts/split-catalog.ts scripts/
# Writes the site to backend/src/main/resources/static (see vite.config.ts).
RUN npm run build

# ---- 2. The server jar -------------------------------------------------------------------------
FROM maven:3.9-eclipse-temurin-21 AS server
WORKDIR /build
# Download the Java libraries first, so a rebuild that only changes code can reuse this layer.
COPY backend/pom.xml backend/pom.xml
RUN mvn -B -ntp -q -f backend/pom.xml dependency:go-offline
COPY backend backend
# The API reads the game list and the Steam numbers from the React app (see backend/pom.xml).
COPY src/data/catalog.json src/data/facts.json src/data/
COPY --from=site /build/backend/src/main/resources/static backend/src/main/resources/static
# The tests run in GitHub Actions, not on every deploy.
RUN mvn -B -ntp -f backend/pom.xml package -Dmaven.test.skip=true

# ---- 3. Run ------------------------------------------------------------------------------------
FROM eclipse-temurin:21-jre
RUN useradd --system --uid 10001 --no-create-home gamelarp && mkdir /data && chown gamelarp /data
WORKDIR /app
COPY --from=server /build/backend/target/gamelarp.jar gamelarp.jar
# Free hosting gives 512 MB of memory and a slice of one CPU. Cap the heap at about half the
# memory (the rest is Java's own overhead), use the simplest garbage collector and the
# quick-starting compiler, and restart instead of limping on if memory ever runs out.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=50 -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -Xss512k -XX:+ExitOnOutOfMemoryError"
# Uploaded pictures. Mount a volume here, or they are gone with the container.
ENV DATA_DIR=/data
# The server listens on $PORT (Render sets it), or 8090. The database comes from DB_URL,
# DB_USERNAME and DB_PASSWORD.
EXPOSE 8090
USER gamelarp
ENTRYPOINT ["java", "-jar", "/app/gamelarp.jar"]
