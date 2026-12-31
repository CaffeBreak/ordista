ephemeral "sops_file" "terraform" {
  source_file = "${path.module}/secrets/terraform.yaml"
}

provider "cloudflare" {
  api_token = data.sops_file.production.data["CLOUDFLARE_API_TOKEN"]
}

provider "github" {
  owner = "CaffeBreak"
  token = ephemeral.sops_file.terraform.data["GITHUB_TOKEN"]
}
