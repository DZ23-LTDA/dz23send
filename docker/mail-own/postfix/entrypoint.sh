#!/bin/sh
set -eu

postconf -e "myhostname=${POSTFIX_MYHOSTNAME:-dz23-mta.local}"
postconf -e "inet_interfaces=all"
postconf -M smtp/inet="smtp inet n - n - - smtpd"
postconf -e "mynetworks=127.0.0.0/8"
postconf -e "smtpd_relay_restrictions=reject_unauth_destination"
postconf -e "smtpd_recipient_restrictions=reject_unauth_destination"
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
