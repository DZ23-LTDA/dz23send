FROM debian:bookworm-slim

RUN apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install --no-install-recommends -y postfix ca-certificates netcat-openbsd \
  && cp -a /etc/postfix /opt/postfix-config \
  && cp -a /var/spool/postfix /opt/postfix-spool \
  && rm -rf /var/lib/apt/lists/*

COPY entrypoint.sh /entrypoint.sh
RUN chmod 0755 /entrypoint.sh

ENTRYPOINT ["/entrypoint.sh"]
