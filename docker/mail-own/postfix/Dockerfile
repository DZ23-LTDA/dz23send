# trivy:ignore:AVD-DS-0002 -- Postfix entrypoint must initialize and bind the
# privileged MTA ports as root; the compose service drops all other caps and
# runs read-only with a dedicated spool/config volume.
FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e

RUN apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install --no-install-recommends -y \
    postfix=3.7.11-0+deb12u1 \
    ca-certificates=20250419~deb12u2 \
    netcat-openbsd=1.219-1 \
  && cp -a /etc/postfix /opt/postfix-config \
  && cp -a /var/spool/postfix /opt/postfix-spool \
  && rm -rf /var/lib/apt/lists/*

COPY entrypoint.sh /entrypoint.sh
RUN chmod 0755 /entrypoint.sh

ENTRYPOINT ["/entrypoint.sh"]
