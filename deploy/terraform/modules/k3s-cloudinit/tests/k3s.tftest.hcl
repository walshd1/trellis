# terraform test: rendered k3s cloud-config (no provider).
variables {
  k3s_version = "v1.33.4+k3s1"
  token       = "fake-k3s-join-token-00000000000000000"
}

run "first_server" {
  command = plan
  variables {
    role    = "server"
    tls_san = ["10.0.1.10"]
  }
  assert {
    condition     = strcontains(output.install_command, "--secrets-encryption") && strcontains(output.install_command, "--cluster-init") && strcontains(output.install_command, "--disable=traefik")
    error_message = "secrets encryption on, embedded etcd, built-in Traefik off"
  }
  assert {
    condition     = strcontains(output.install_command, "INSTALL_K3S_VERSION='v1.33.4+k3s1'") && !strcontains(output.install_command, "fake-k3s-join-token")
    error_message = "pinned version; the token stays in a 0600 file"
  }
  assert {
    condition     = yamldecode(trimprefix(output.user_data, "#cloud-config\n")).ssh_pwauth == false
    error_message = "no SSH passwords"
  }
}

run "agent_joins" {
  command = plan
  variables {
    role       = "agent"
    server_url = "https://10.0.1.10:6443"
    airgap     = true
  }
  assert {
    condition     = strcontains(output.install_command, "K3S_URL='https://10.0.1.10:6443'") && strcontains(output.install_command, "INSTALL_K3S_SKIP_DOWNLOAD=true")
    error_message = "agent joins the server; air-gapped install uses local files"
  }
}

run "refuses_an_unpinned_version" {
  command = plan
  variables {
    role        = "server"
    k3s_version = "latest"
  }
  expect_failures = [var.k3s_version]
}

run "refuses_a_kubernetes_older_than_the_chart_supports" {
  command = plan
  variables {
    role        = "server"
    k3s_version = "v1.31.4+k3s1"
  }
  expect_failures = [var.k3s_version]
}
