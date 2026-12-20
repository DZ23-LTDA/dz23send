#!/bin/sh
set -eu

runtime_config=/run/postfix
mkdir -p "$runtime_config"
cp -a /opt/postfix-config/. "$runtime_config"/
rm -f "$runtime_config/makedefs.out"
chown postfix:postfix /var/lib/postfix
if [ ! -d /var/spool/postfix/maildrop ]; then
  cp -a /opt/postfix-spool/. /var/spool/postfix/
fi
postconf_runtime() { postconf -c "$runtime_config" "$@"; }
postmap_runtime() { postmap -c "$runtime_config" "$@"; }
postfix_runtime() { postfix -c "$runtime_config" "$@"; }

postconf_runtime -e "myhostname=${POSTFIX_MYHOSTNAME:-dz23-mta.local}"
postconf_runtime -e "inet_interfaces=all"
postconf_runtime -e "inet_protocols=${POSTFIX_INET_PROTOCOLS:-all}"
postconf_runtime -M smtp/inet="smtp inet n - n - - smtpd"
postconf_runtime -e "mynetworks=127.0.0.0/8"
postconf_runtime -e "smtpd_relay_restrictions=reject_unauth_destination"
postconf_runtime -e "smtpd_recipient_restrictions=reject_unauth_destination"
module_forward_enabled=${POSTFIX_MODULE_FORWARD_ENABLED:-true}
module_mailbox_enabled=${POSTFIX_MODULE_MAILBOX_ENABLED:-true}
case "$module_forward_enabled" in true|false) ;; *) echo "POSTFIX_MODULE_FORWARD_ENABLED must be exactly true or false" >&2; exit 1 ;; esac
case "$module_mailbox_enabled" in true|false) ;; *) echo "POSTFIX_MODULE_MAILBOX_ENABLED must be exactly true or false" >&2; exit 1 ;; esac
# Keep transient delivery failures in Postfix's queue long enough for retry,
# while making the policy explicit and inspectable in every environment.
postconf_runtime -e "queue_run_delay=${POSTFIX_QUEUE_RUN_DELAY:-300s}"
postconf_runtime -e "minimal_backoff_time=${POSTFIX_MINIMAL_BACKOFF_TIME:-30m}"
postconf_runtime -e "maximal_backoff_time=${POSTFIX_MAXIMAL_BACKOFF_TIME:-4h}"
postconf_runtime -e "maximal_queue_lifetime=${POSTFIX_MAXIMAL_QUEUE_LIFETIME:-5d}"
postconf_runtime -e "bounce_queue_lifetime=${POSTFIX_BOUNCE_QUEUE_LIFETIME:-5d}"
if { [ -n "${POSTFIX_INBOUND_TRANSPORT_DOMAIN:-}" ] && [ -n "${POSTFIX_INBOUND_HOST:-}" ]; } || \
   { [ -n "${POSTFIX_FORWARD_TRANSPORT_DOMAIN:-}" ] && [ -n "${POSTFIX_FORWARD_HOST:-}" ]; } || \
   { [ -n "${POSTFIX_MAILBOX_TRANSPORT_DOMAIN:-}" ] && [ -n "${POSTFIX_MAILBOX_TRANSPORT_HOST:-}" ]; }; then
  : > "$runtime_config/transport"
  if [ -n "${POSTFIX_INBOUND_TRANSPORT_DOMAIN:-}" ] && [ -n "${POSTFIX_INBOUND_HOST:-}" ]; then
    printf '%s smtp:[%s]:%s\n' \
      "$POSTFIX_INBOUND_TRANSPORT_DOMAIN" \
      "$POSTFIX_INBOUND_HOST" \
      "${POSTFIX_INBOUND_PORT:-10025}" >> "$runtime_config/transport"
  fi
  if [ -n "${POSTFIX_MAILBOX_TRANSPORT_HOST:-}" ] && [ -n "${POSTFIX_MAILBOX_RECIPIENTS:-}" ]; then
    old_ifs=$IFS
    IFS=,
    for recipient in $POSTFIX_MAILBOX_RECIPIENTS; do
      # Exact recipient entries take precedence over the domain transport,
      # sending owned mailboxes to Stalwart's LMTP listener.
      printf '%s lmtp:[%s]:%s\n' \
        "$recipient" \
        "$POSTFIX_MAILBOX_TRANSPORT_HOST" \
        "${POSTFIX_MAILBOX_TRANSPORT_PORT:-24}" >> "$runtime_config/transport"
    done
    IFS=$old_ifs
  fi
  if [ -n "${POSTFIX_FORWARD_TRANSPORT_DOMAIN:-}" ] && [ -n "${POSTFIX_FORWARD_HOST:-}" ]; then
    printf '%s smtp:[%s]:%s\n' \
      "$POSTFIX_FORWARD_TRANSPORT_DOMAIN" \
      "$POSTFIX_FORWARD_HOST" \
      "${POSTFIX_FORWARD_PORT:-10026}" >> "$runtime_config/transport"
  fi
  postmap_runtime "$runtime_config/transport"
  relay_domains="${POSTFIX_INBOUND_TRANSPORT_DOMAIN:-} ${POSTFIX_FORWARD_TRANSPORT_DOMAIN:-} ${POSTFIX_MAILBOX_TRANSPORT_DOMAIN:-}"
  postconf_runtime -e "relay_domains=${relay_domains}"
  postconf_runtime -e "transport_maps=hash:$runtime_config/transport"
  active_recipients=""
  if [ -n "${POSTFIX_FORWARDING_RECIPIENTS+x}" ] || [ -n "${POSTFIX_MAILBOX_RECIPIENTS+x}" ]; then
    if [ "$module_forward_enabled" = "true" ]; then
      active_recipients=${POSTFIX_FORWARDING_RECIPIENTS:-}
    fi
    if [ "$module_mailbox_enabled" = "true" ] && [ -n "${POSTFIX_MAILBOX_RECIPIENTS:-}" ]; then
      if [ -n "$active_recipients" ]; then active_recipients="$active_recipients,${POSTFIX_MAILBOX_RECIPIENTS}"; else active_recipients=${POSTFIX_MAILBOX_RECIPIENTS}; fi
    fi
  elif [ "$module_forward_enabled" = "true" ] || [ "$module_mailbox_enabled" = "true" ]; then
    active_recipients=${POSTFIX_INBOUND_RECIPIENTS:-}
  fi
  if [ -n "$active_recipients" ] || [ -n "${POSTFIX_INBOUND_RECIPIENTS:-}" ] || \
     [ -n "${POSTFIX_FORWARDING_RECIPIENTS+x}" ] || [ -n "${POSTFIX_MAILBOX_RECIPIENTS+x}" ]; then
    : > "$runtime_config/recipient_access"
    old_ifs=$IFS
    IFS=,
    for recipient in $active_recipients; do
      escaped_recipient=$(printf '%s' "$recipient" | sed 's/[.]/[.]/g')
      printf '/^%s$/ OK\n' "$escaped_recipient" >> "$runtime_config/recipient_access"
    done
    IFS=$old_ifs
    printf '/^.*$/ REJECT 550 5.1.1 recipient not configured\n' >> "$runtime_config/recipient_access"
    postconf_runtime -e "smtpd_recipient_restrictions=check_recipient_access regexp:$runtime_config/recipient_access"
  fi
  # The Docker service name is resolved by Docker DNS. Keep the internal
  # transport client outside Postfix's chroot so it can use that resolver.
  postconf_runtime -M smtp/unix="smtp unix - - n - - smtp"
fi
postconf_runtime -e "smtpd_milters=inet:rspamd:11332"
postconf_runtime -e "non_smtpd_milters=inet:rspamd:11332"
postconf_runtime -e "milter_protocol=6"
postconf_runtime -e "milter_default_action=accept"
postconf_runtime -e "milter_connect_macros=i _ {daemon_name} {client_addr}"
postconf_runtime -e "milter_mail_macros=i {mail_addr} {client_addr} {client_name}"
postconf_runtime -e "milter_rcpt_macros=i {rcpt_addr}"
postconf_runtime -e "smtpd_tls_security_level=may"
postconf_runtime -e "smtpd_tls_auth_only=yes"
postconf_runtime -e "disable_vrfy_command=yes"
postconf_runtime -e "maillog_file=${POSTFIX_MAILLOG_PATH:-/dev/stdout}"

attempt=0
until nc -z -w 1 rspamd 11332; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 30 ]; then
    echo "Rspamd milter did not become ready on rspamd:11332" >&2
    exit 1
  fi
  sleep 1
done

postfix_runtime check
exec postfix -c "$runtime_config" start-fg
