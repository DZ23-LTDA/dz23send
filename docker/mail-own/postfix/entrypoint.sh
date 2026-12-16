#!/bin/sh
set -eu

postconf -e "myhostname=${POSTFIX_MYHOSTNAME:-dz23-mta.local}"
postconf -e "inet_interfaces=all"
postconf -M smtp/inet="smtp inet n - n - - smtpd"
postconf -e "mynetworks=127.0.0.0/8"
postconf -e "smtpd_relay_restrictions=reject_unauth_destination"
postconf -e "smtpd_recipient_restrictions=reject_unauth_destination"
# Keep transient delivery failures in Postfix's queue long enough for retry,
# while making the policy explicit and inspectable in every environment.
postconf -e "queue_run_delay=${POSTFIX_QUEUE_RUN_DELAY:-300s}"
postconf -e "minimal_backoff_time=${POSTFIX_MINIMAL_BACKOFF_TIME:-30m}"
postconf -e "maximal_backoff_time=${POSTFIX_MAXIMAL_BACKOFF_TIME:-4h}"
postconf -e "maximal_queue_lifetime=${POSTFIX_MAXIMAL_QUEUE_LIFETIME:-5d}"
postconf -e "bounce_queue_lifetime=${POSTFIX_BOUNCE_QUEUE_LIFETIME:-5d}"
if { [ -n "${POSTFIX_INBOUND_TRANSPORT_DOMAIN:-}" ] && [ -n "${POSTFIX_INBOUND_HOST:-}" ]; } || \
   { [ -n "${POSTFIX_FORWARD_TRANSPORT_DOMAIN:-}" ] && [ -n "${POSTFIX_FORWARD_HOST:-}" ]; }; then
  : > /etc/postfix/transport
  if [ -n "${POSTFIX_INBOUND_TRANSPORT_DOMAIN:-}" ] && [ -n "${POSTFIX_INBOUND_HOST:-}" ]; then
    printf '%s smtp:[%s]:%s\n' \
      "$POSTFIX_INBOUND_TRANSPORT_DOMAIN" \
      "$POSTFIX_INBOUND_HOST" \
      "${POSTFIX_INBOUND_PORT:-10025}" >> /etc/postfix/transport
  fi
  if [ -n "${POSTFIX_FORWARD_TRANSPORT_DOMAIN:-}" ] && [ -n "${POSTFIX_FORWARD_HOST:-}" ]; then
    printf '%s smtp:[%s]:%s\n' \
      "$POSTFIX_FORWARD_TRANSPORT_DOMAIN" \
      "$POSTFIX_FORWARD_HOST" \
      "${POSTFIX_FORWARD_PORT:-10026}" >> /etc/postfix/transport
  fi
  postmap /etc/postfix/transport
  relay_domains="${POSTFIX_INBOUND_TRANSPORT_DOMAIN:-} ${POSTFIX_FORWARD_TRANSPORT_DOMAIN:-}"
  postconf -e "relay_domains=${relay_domains}"
  postconf -e "transport_maps=hash:/etc/postfix/transport"
  if [ -n "${POSTFIX_INBOUND_RECIPIENTS:-}" ]; then
    : > /etc/postfix/recipient_access
    old_ifs=$IFS
    IFS=,
    for recipient in $POSTFIX_INBOUND_RECIPIENTS; do
      escaped_recipient=$(printf '%s' "$recipient" | sed 's/[.]/[.]/g')
      printf '/^%s$/ OK\n' "$escaped_recipient" >> /etc/postfix/recipient_access
    done
    IFS=$old_ifs
    printf '/^.*$/ REJECT 550 5.1.1 recipient not configured\n' >> /etc/postfix/recipient_access
    postconf -e "smtpd_recipient_restrictions=check_recipient_access regexp:/etc/postfix/recipient_access"
  fi
  # The Docker service name is resolved by Docker DNS. Keep the internal
  # transport client outside Postfix's chroot so it can use that resolver.
  postconf -M smtp/unix="smtp unix - - n - - smtp"
fi
postconf -e "smtpd_milters=inet:rspamd:11332"
postconf -e "non_smtpd_milters=inet:rspamd:11332"
postconf -e "milter_protocol=6"
postconf -e "milter_default_action=accept"
postconf -e "milter_connect_macros=i _ {daemon_name} {client_addr}"
postconf -e "milter_mail_macros=i {mail_addr} {client_addr} {client_name}"
postconf -e "milter_rcpt_macros=i {rcpt_addr}"
postconf -e "smtpd_tls_security_level=may"
postconf -e "smtpd_tls_auth_only=yes"
postconf -e "disable_vrfy_command=yes"
postconf -e "maillog_file=${POSTFIX_MAILLOG_PATH:-/dev/stdout}"

attempt=0
until nc -z -w 1 rspamd 11332; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 30 ]; then
    echo "Rspamd milter did not become ready on rspamd:11332" >&2
    exit 1
  fi
  sleep 1
done

postfix check
exec postfix start-fg
