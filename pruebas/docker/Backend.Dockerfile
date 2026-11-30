FROM grafana/k6:2.0.0 AS k6
FROM eclipse-temurin:21-jdk
COPY --from=k6 /usr/bin/k6 /usr/local/bin/k6
WORKDIR /workspace/Backend
# El código se monta al ejecutar el perfil opcional; no se incluyen secretos en la imagen.
