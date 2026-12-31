locals {
  cloudflare_account_id = "086a84b440e09bc83330fe07f1966f5d"
}

import {
  to = cloudflare_d1_database.ordista
  id = "${local.cloudflare_account_id}/f3ac9952-a05a-4572-9b78-fb8fddeade58"
}

resource "cloudflare_d1_database" "ordista" {
  account_id = local.cloudflare_account_id
  name       = "ordista-db"

  # NOTE: 省略すると変更がなくてもplanに差分が出る
  read_replication = {
    mode = "disabled"
  }

  lifecycle {
    # NOTE: 破棄するとデータベースのデータがすべて失われる
    prevent_destroy = true
  }
}
