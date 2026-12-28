# Caddy in front of a primary and its warm standby (docker-compose.ha.yml): requests go to the server whose /ready answers
# 200 (only the primary does), checked every 2 seconds, so a promotion moves the traffic without a DNS change.
{$TRELLIS_SYNC_DOMAIN} {
	encode gzip
	request_body {
		# keep >= TRELLIS_SYNC_MAX_BODY / TRELLIS_SYNC_MAX_ATTACHMENT_BYTES
		max_size 60MB
	}
	# the request id and trace context come from this proxy and the server, never from the client
	# (the server keeps its own request id either way; see TRELLIS_SYNC_UPSTREAM_IDS)
	request_header -X-Request-Id
	request_header -Traceparent
	request_header -Tracestate
	reverse_proxy trellis-primary:8787 trellis-standby:8787 {
		lb_policy first
		health_uri /ready
		health_interval 2s
		health_timeout 2s
		health_status 200
		# live-update streams (/v1/events) stay open: flush at once, no read timeout on the upstream
		flush_interval -1
	}
	header {
		Strict-Transport-Security "max-age=31536000"
		-Server
	}
}
