# Nightly backup CronJob (the chart has none yet): an init container runs `trellis-sync-server backup` against a node's
# volume into an emptyDir, then rclone copies the result to object storage. It authenticates with the cloud's workload
# identity (IRSA, GKE Workload Identity, Azure Workload Identity: service account annotations / pod labels) or with
# keys from an existing Secret (S3-compatible EU providers, MinIO). One CronJob per node volume; the pod is scheduled
# next to the node pod because the volume is ReadWriteOnce.

locals {
  backup_on = var.backup.enabled
  # the chart's fullname: release name, or <release>-trellis when the release name does not contain "trellis"
  fullname           = substr(strcontains(var.release_name, "trellis") ? var.release_name : "${var.release_name}-trellis", 0, 50)
  backup_node_count  = var.mode == "cluster" ? var.cluster_nodes : 1
  backup_targets     = local.backup_on ? { for i in range(local.backup_node_count) : tostring(i) => "${local.fullname}-${var.backup.component}-${i}" } : {}
  credentials_secret = var.use_backup_credentials ? "${local.fullname}-backup-credentials" : var.backup.credentials_secret
  rclone_env = merge(
    { RCLONE_CONFIG_BACKUP_TYPE = var.backup.remote_type },
    # workload identity unless keys come from a Secret (rclone env_auth: AWS web identity, GCE metadata, Azure WI)
    local.credentials_secret == "" ? { RCLONE_CONFIG_BACKUP_ENV_AUTH = "true" } : {},
    { for k, v in var.backup.options : "RCLONE_CONFIG_BACKUP_${upper(k)}" => v }
  )
}

resource "kubernetes_secret_v1" "backup_credentials" {
  count = local.backup_on && var.use_backup_credentials ? 1 : 0
  metadata {
    name      = "${local.fullname}-backup-credentials"
    namespace = var.namespace
    labels    = { "app.kubernetes.io/part-of" = "trellis", "app.kubernetes.io/component" = "backup" }
  }
  type             = "Opaque"
  data_wo          = var.backup_credentials
  data_wo_revision = var.backup_credentials_revision
  depends_on       = [kubernetes_namespace_v1.trellis]
}

resource "kubernetes_service_account_v1" "backup" {
  count = local.backup_on ? 1 : 0
  metadata {
    name        = "${local.fullname}-backup"
    namespace   = var.namespace
    annotations = var.backup.service_account_annotations
    labels      = { "app.kubernetes.io/part-of" = "trellis", "app.kubernetes.io/component" = "backup" }
  }
  automount_service_account_token = var.backup.automount_token
  depends_on                      = [kubernetes_namespace_v1.trellis]
}

resource "kubernetes_cron_job_v1" "backup" {
  for_each = local.backup_targets
  metadata {
    name      = "${local.fullname}-backup-${each.key}"
    namespace = var.namespace
    labels    = { "app.kubernetes.io/part-of" = "trellis", "app.kubernetes.io/component" = "backup" }
  }
  spec {
    schedule                      = var.backup.schedule
    timezone                      = "Etc/UTC"
    concurrency_policy            = "Forbid"
    successful_jobs_history_limit = 3
    failed_jobs_history_limit     = 3
    starting_deadline_seconds     = 3600
    job_template {
      metadata {
        labels = { "app.kubernetes.io/component" = "backup" }
      }
      spec {
        backoff_limit              = 2
        ttl_seconds_after_finished = "86400"
        template {
          metadata {
            labels = merge({ "app.kubernetes.io/part-of" = "trellis", "app.kubernetes.io/component" = "backup" }, var.backup.pod_labels)
          }
          spec {
            service_account_name            = kubernetes_service_account_v1.backup[0].metadata[0].name
            automount_service_account_token = var.backup.automount_token
            restart_policy                  = "OnFailure"
            security_context {
              run_as_non_root = true
              run_as_user     = "1000"
              run_as_group    = "1000"
              fs_group        = "1000"
              seccomp_profile {
                type = "RuntimeDefault"
              }
            }
            affinity {
              pod_affinity {
                required_during_scheduling_ignored_during_execution {
                  topology_key = "kubernetes.io/hostname"
                  label_selector {
                    match_labels = { "statefulset.kubernetes.io/pod-name" = each.value }
                  }
                }
              }
            }
            init_container {
              name  = "backup"
              image = var.image_digest != "" ? "${var.image_repository}@${var.image_digest}" : var.backup.trellis_image
              args  = ["backup", "/backups", "--data-dir", "/data"]
              security_context {
                allow_privilege_escalation = false
                read_only_root_filesystem  = true
                privileged                 = false
                run_as_non_root            = true
                capabilities {
                  drop = ["ALL"]
                }
              }
              resources {
                requests = { cpu = "50m", memory = "128Mi" }
                limits   = { cpu = "1", memory = "512Mi" }
              }
              volume_mount {
                name       = "data"
                mount_path = "/data"
              }
              volume_mount {
                name       = "backups"
                mount_path = "/backups"
              }
              volume_mount {
                name       = "tmp"
                mount_path = "/tmp"
              }
            }
            container {
              name  = "upload"
              image = var.backup.rclone_image
              args  = ["copy", "/backups", "backup:${var.backup.bucket}/${var.backup.prefix}/${each.key}", "--immutable", "--config", "/tmp/rclone.conf"]
              dynamic "env" {
                for_each = local.rclone_env
                content {
                  name  = env.key
                  value = env.value
                }
              }
              env {
                name  = "HOME"
                value = "/tmp"
              }
              dynamic "env_from" {
                for_each = local.credentials_secret == "" ? [] : [local.credentials_secret]
                content {
                  secret_ref {
                    name = env_from.value
                  }
                }
              }
              security_context {
                allow_privilege_escalation = false
                read_only_root_filesystem  = true
                privileged                 = false
                run_as_non_root            = true
                capabilities {
                  drop = ["ALL"]
                }
              }
              resources {
                requests = { cpu = "50m", memory = "64Mi" }
                limits   = { cpu = "1", memory = "256Mi" }
              }
              volume_mount {
                name       = "backups"
                mount_path = "/backups"
                read_only  = true
              }
              volume_mount {
                name       = "tmp"
                mount_path = "/tmp"
              }
            }
            volume {
              name = "data"
              persistent_volume_claim {
                claim_name = "data-${each.value}"
              }
            }
            volume {
              name = "backups"
              empty_dir {
                size_limit = var.backup.scratch_size
              }
            }
            volume {
              name = "tmp"
              empty_dir {
                medium     = "Memory"
                size_limit = "32Mi"
              }
            }
          }
        }
      }
    }
  }
  depends_on = [helm_release.trellis, kubernetes_secret_v1.backup_credentials]
}
