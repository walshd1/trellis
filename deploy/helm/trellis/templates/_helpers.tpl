{{/* Names, labels and the shared pod pieces of the Trellis chart (package o-ops). */}}

{{- define "trellis.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "trellis.fullname" -}}
{{- if .Values.fullnameOverride -}}
{{- .Values.fullnameOverride | trunc 50 | trimSuffix "-" -}}
{{- else if contains (include "trellis.name" .) .Release.Name -}}
{{- .Release.Name | trunc 50 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name (include "trellis.name" .) | trunc 50 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "trellis.labels" -}}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" }}
app.kubernetes.io/name: {{ include "trellis.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/part-of: trellis
{{- end -}}

{{/* selector labels of one component: (dict "ctx" $ "component" "node") */}}
{{- define "trellis.selector" -}}
app.kubernetes.io/name: {{ include "trellis.name" .ctx }}
app.kubernetes.io/instance: {{ .ctx.Release.Name }}
app.kubernetes.io/component: {{ .component }}
{{- end -}}

{{- define "trellis.image" -}}
{{- $tag := default .Chart.AppVersion .Values.image.tag -}}
{{- if eq $tag "latest" -}}{{- fail "image.tag must not be latest: pin a version (or image.digest)" -}}{{- end -}}
{{- if .Values.image.digest -}}
{{- printf "%s@%s" .Values.image.repository .Values.image.digest -}}
{{- else -}}
{{- printf "%s:%s" .Values.image.repository $tag -}}
{{- end -}}
{{- end -}}

{{- define "trellis.secretName" -}}
{{- if .Values.existingSecret -}}{{ .Values.existingSecret }}{{- else if .Values.secrets.create -}}{{ include "trellis.fullname" . }}-secrets{{- else -}}
{{- fail "set existingSecret (a Secret with the keys tokens, metrics-token, and replica-token / node-token as the mode needs) or secrets.create=true with the secrets.* values" -}}
{{- end -}}
{{- end -}}

{{- define "trellis.graceMs" -}}{{ mul .Values.shutdownGraceSeconds 1000 }}{{- end -}}
{{- define "trellis.terminationGrace" -}}{{ add .Values.shutdownGraceSeconds .Values.preStopSleepSeconds 15 }}{{- end -}}

{{/* pod-level settings every Trellis pod shares */}}
{{- define "trellis.podCommon" -}}
{{- with .Values.imagePullSecrets }}
imagePullSecrets:
  {{- toYaml . | nindent 2 }}
{{- end }}
securityContext:
  {{- toYaml .Values.podSecurityContext | nindent 2 }}
terminationGracePeriodSeconds: {{ include "trellis.terminationGrace" . }}
enableServiceLinks: false
{{- end -}}

{{/* topology spread for a component: (dict "ctx" $ "component" "node") */}}
{{- define "trellis.spread" -}}
{{- if .ctx.Values.topologySpread.enabled }}
topologySpreadConstraints:
  - maxSkew: 1
    topologyKey: {{ .ctx.Values.topologySpread.topologyKey }}
    whenUnsatisfiable: {{ .ctx.Values.topologySpread.whenUnsatisfiable }}
    labelSelector:
      matchLabels:
        {{- include "trellis.selector" (dict "ctx" .ctx "component" .component) | nindent 8 }}
{{- end }}
{{- end -}}

{{/* the probes of a component listening on port name "http" */}}
{{- define "trellis.probes" -}}
startupProbe:
  httpGet: { path: /health, port: http }
  periodSeconds: 2
  failureThreshold: 30
  timeoutSeconds: 3
livenessProbe:
  httpGet: { path: /health, port: http }
  periodSeconds: 10
  failureThreshold: 3
  timeoutSeconds: 3
readinessProbe:
  httpGet: { path: /ready, port: http }
  periodSeconds: 5
  failureThreshold: 2
  timeoutSeconds: 3
lifecycle:
  preStop:
    sleep:
      seconds: {{ .Values.preStopSleepSeconds }}
{{- end -}}

{{/* metrics environment (the listener on all interfaces needs the token file) */}}
{{- define "trellis.metricsEnv" -}}
{{- if .Values.metrics.enabled }}
- name: TRELLIS_METRICS
  value: "1"
- name: TRELLIS_METRICS_ADDR
  value: {{ printf "0.0.0.0:%v" .Values.metrics.port | quote }}
- name: TRELLIS_METRICS_TOKEN_FILE
  value: /run/secrets/trellis/metrics-token
{{- end }}
{{- end -}}

{{/* the secret files volume: tokens and, in cluster mode, the shared server key (nodes) and the metrics token */}}
{{- define "trellis.secretVolume" -}}
- name: secrets
  secret:
    secretName: {{ include "trellis.secretName" .ctx }}
    defaultMode: 288  # 0440 (written in decimal: YAML 1.1 and 1.2 parsers read a leading 0 differently)
    items:
      {{- if .tokens }}
      - { key: tokens, path: tokens }
      {{- if eq .ctx.Values.mode "cluster" }}
      - { key: server-key, path: server-key }
      {{- end }}
      {{- end }}
      {{- if .ctx.Values.metrics.enabled }}
      - { key: metrics-token, path: metrics-token }
      {{- end }}
- name: tmp
  emptyDir:
    medium: Memory
    sizeLimit: {{ .ctx.Values.tmpSizeLimit }}
{{- end -}}

{{/* a node or standby container: (dict "ctx" $ "role" "primary"|"standby") */}}
{{- define "trellis.nodeContainer" -}}
{{- $ctx := .ctx -}}
{{- $fn := include "trellis.fullname" $ctx -}}
- name: trellis
  image: {{ include "trellis.image" $ctx }}
  imagePullPolicy: {{ $ctx.Values.image.pullPolicy }}
  args: ["serve"]
  ports:
    - { name: http, containerPort: 8787, protocol: TCP }
    {{- if $ctx.Values.metrics.enabled }}
    - { name: metrics, containerPort: {{ $ctx.Values.metrics.port }}, protocol: TCP }
    {{- end }}
  envFrom:
    - configMapRef:
        name: {{ $fn }}-config
  env:
    - name: TRELLIS_POD_INDEX
      valueFrom:
        fieldRef:
          fieldPath: metadata.labels['apps.kubernetes.io/pod-index']
    - name: TRELLIS_SYNC_DATA_DIR
      value: /data
    - name: TRELLIS_SYNC_HOST
      value: 0.0.0.0
    - name: PORT
      value: "8787"
    - name: TRELLIS_SYNC_TOKENS_FILE
      value: /run/secrets/trellis/tokens
    - name: TRELLIS_SHUTDOWN_GRACE_MS
      value: {{ include "trellis.graceMs" $ctx | quote }}
    {{- include "trellis.metricsEnv" $ctx | nindent 4 }}
    {{- $standbys := or (eq $ctx.Values.mode "ha") (and (eq $ctx.Values.mode "cluster") $ctx.Values.standby.enabled) }}
    {{- if $standbys }}
    - name: TRELLIS_SYNC_REPLICA_TOKEN
      valueFrom:
        secretKeyRef: { name: {{ include "trellis.secretName" $ctx }}, key: replica-token }
    # in-cluster plain http between the pair, limited by the NetworkPolicy (use a service mesh for mTLS)
    - name: TRELLIS_SYNC_REPLICA_ALLOW_HTTP
      value: "1"
    {{- if eq .role "standby" }}
    - name: TRELLIS_SYNC_ROLE
      value: standby
    - name: TRELLIS_SYNC_REPLICA_FROM
      value: {{ printf "http://%s-node-$(TRELLIS_POD_INDEX).%s-node-headless:8787" $fn $fn | quote }}
    - name: TRELLIS_SYNC_PEER
      value: {{ printf "http://%s-node-$(TRELLIS_POD_INDEX).%s-node-headless:8787" $fn $fn | quote }}
    {{- else }}
    - name: TRELLIS_SYNC_ROLE
      value: primary
    - name: TRELLIS_SYNC_PEER
      value: {{ printf "http://%s-standby-$(TRELLIS_POD_INDEX).%s-standby-headless:8787" $fn $fn | quote }}
    {{- end }}
    {{- end }}
    {{- if eq $ctx.Values.mode "cluster" }}
    - name: TRELLIS_NODE_ID
      valueFrom:
        fieldRef: { fieldPath: metadata.name }
    - name: TRELLIS_NODE_CONTROL_URL
      value: {{ printf "http://%s-control:8788" $fn | quote }}
    - name: TRELLIS_PROXY_NODE_TOKEN
      valueFrom:
        secretKeyRef: { name: {{ include "trellis.secretName" $ctx }}, key: node-token }
    # the server identity key every node shares (a cluster node refuses to start without it); rotate it in the Secret
    - name: TRELLIS_SYNC_SERVER_KEY_FILE
      value: /run/secrets/trellis/server-key
    {{- end }}
    {{- with $ctx.Values.node.extraEnv }}
    {{- toYaml . | nindent 4 }}
    {{- end }}
  {{- include "trellis.probes" $ctx | nindent 2 }}
  resources:
    {{- toYaml $ctx.Values.node.resources | nindent 4 }}
  securityContext:
    {{- toYaml $ctx.Values.securityContext | nindent 4 }}
  volumeMounts:
    - { name: data, mountPath: /data }
    - { name: tmp, mountPath: /tmp }
    - { name: secrets, mountPath: /run/secrets/trellis, readOnly: true }
{{- end -}}

{{/* One NetworkPolicy peer: the pods of one component of this release. */}}
{{- define "trellis.peer" -}}
- podSelector:
    matchLabels:
      app.kubernetes.io/name: {{ .name }}
      app.kubernetes.io/instance: {{ .release }}
      app.kubernetes.io/component: {{ .component }}
{{- end }}
