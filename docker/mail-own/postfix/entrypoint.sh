#!/bin/sh
set -eu

postconf -e "myhostname=${POSTFIX_MYHOSTNAME:-dz23-mta.local}"
postconf -e "inet_interfaces=all"
postconf -e "mynetworks=127.0.0.0/8"
postconf -e "smtpd_relay_restrictions=reject_unauth_destination"
postconf -e "smtpd_recipient_restrictions=reject_unauth_destination"
postconf -e "smtpd_tls_security_level=may"
postconf -e "smtpd_tls_auth_only=yes"
postconf -e "disable_vrfy_command=yes"
postconf -e "maillog_file=/dev/stdout"

postfix check
exec postfix start-fg
