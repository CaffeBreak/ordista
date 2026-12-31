data "sops_file" "production" {
  source_file = "${path.module}/secrets/production.yaml"
}

resource "github_actions_environment_secret" "production" {
  for_each = nonsensitive(toset(keys(data.sops_file.production.data)))

  repository  = "ordista"
  environment = "production"
  secret_name = each.key
  value       = data.sops_file.production.data[each.key]
}
