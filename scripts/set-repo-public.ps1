param(
  [ValidateSet('gitee', 'github')][string]$Platform = 'gitee',
  [string]$Owner = '',
  [string]$Repo = '仓库1'
)

$token = $env:REPO_TOKEN
if (-not $token) { throw '请先设置环境变量 REPO_TOKEN（具备仓库管理权限的 Personal Access Token）' }

if (-not $Owner) {
  $remote = git remote get-url origin 2>$null
  if ($remote -match '[:/]([^/]+)/([^/]+?)(\.git)?$') {
    $Owner = $Matches[1]
    $Repo = $Matches[2]
  }
}
if (-not $Owner) { throw '无法从 git remote 解析 Owner，请通过 -Owner 指定' }

$headers = @{ 'Authorization' = "token $token"; 'Accept' = 'application/json' }
if ($Platform -eq 'gitee') {
  $url = "https://gitee.com/api/v5/repos/$Owner/$Repo"
  $body = @{ access_token = $token; public = 'true' }
  $res = Invoke-RestMethod -Uri $url -Method Patch -Headers @{ 'Accept' = 'application/json' } -Body $body
  Write-Host "Gitee 仓库 $Owner/$Repo 公开状态：private=$($res.private)"
} else {
  $url = "https://api.github.com/repos/$Owner/$Repo"
  $body = @{ private = $false } | ConvertTo-Json
  $res = Invoke-RestMethod -Uri $url -Method Patch -Headers $headers -Body $body -ContentType 'application/json'
  Write-Host "GitHub 仓库 $Owner/$Repo 公开状态：private=$($res.private)"
}
