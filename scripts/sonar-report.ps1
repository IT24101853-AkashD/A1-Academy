<#
.SYNOPSIS
    Prints the project's SonarCloud Quality Gate verdict, its conditions and the main quality
    metrics, read from the SonarCloud Web API.

.DESCRIPTION
    Shows the result of the latest analysis on main, or of one pull request with -PullRequest.
    The same report is written to the SonarCloud workflow's run summary with -Markdown, so the
    Actions page and the terminal show the same numbers.

    The project is public, so no token is needed. If SONAR_TOKEN is set it is sent anyway, which
    also works while the project is private.

    Exits 1 when the Quality Gate has failed, 0 otherwise.

.EXAMPLE
    ./scripts/sonar-report.ps1                       # main, as a console table
    ./scripts/sonar-report.ps1 -PullRequest 120      # one pull request
    ./scripts/sonar-report.ps1 -Issues               # also list the open issues by severity and rule
    ./scripts/sonar-report.ps1 -Markdown             # Markdown, for $GITHUB_STEP_SUMMARY
#>
param(
    [string]$ProjectKey = 'IT24101853-AkashD_A1-Academy',
    [string]$PullRequest,
    [switch]$Issues,
    [switch]$Markdown
)

$ErrorActionPreference = 'Stop'
$api = 'https://sonarcloud.io/api'
$dashboard = "https://sonarcloud.io/project/overview?id=$ProjectKey"

$headers = @{}
if ($env:SONAR_TOKEN) { $headers.Authorization = "Bearer $($env:SONAR_TOKEN)" }

# Each endpoint names the project parameter differently, so the caller passes its name.
function Get-Sonar($path, $projectParam, $query) {
    $query[$projectParam] = $ProjectKey
    if ($PullRequest) { $query.pullRequest = $PullRequest }
    $pairs = $query.GetEnumerator() | ForEach-Object { "$($_.Key)=$([uri]::EscapeDataString([string]$_.Value))" }
    Invoke-RestMethod -Uri "$api/$path`?$($pairs -join '&')" -Headers $headers
}

# The API's metric keys, in display order, with how each value is shown.
$metrics = [ordered]@{
    alert_status             = @{ Name = 'Quality Gate';                  Format = 'gate' }
    bugs                     = @{ Name = 'Bugs';                          Format = 'int' }
    reliability_rating       = @{ Name = 'Reliability rating';            Format = 'rating' }
    vulnerabilities          = @{ Name = 'Vulnerabilities';               Format = 'int' }
    security_rating          = @{ Name = 'Security rating';               Format = 'rating' }
    security_hotspots        = @{ Name = 'Security hotspots';             Format = 'int' }
    code_smells              = @{ Name = 'Code smells';                   Format = 'int' }
    sqale_index              = @{ Name = 'Technical debt';                Format = 'minutes' }
    sqale_debt_ratio         = @{ Name = 'Technical debt ratio';          Format = 'percent' }
    sqale_rating             = @{ Name = 'Maintainability rating';        Format = 'rating' }
    coverage                 = @{ Name = 'Coverage';                      Format = 'percent' }
    duplicated_lines_density = @{ Name = 'Duplicated lines';              Format = 'percent' }
    cognitive_complexity     = @{ Name = 'Cognitive complexity';          Format = 'int' }
    complexity               = @{ Name = 'Cyclomatic complexity';         Format = 'int' }
    ncloc                    = @{ Name = 'Lines of code';                 Format = 'int' }
}

# Condition metric keys from the Quality Gate API, as the dashboard names them.
$conditionNames = @{
    new_reliability_rating         = 'Reliability rating on new code'
    new_security_rating            = 'Security rating on new code'
    new_maintainability_rating     = 'Maintainability rating on new code'
    new_coverage                   = 'Coverage on new code'
    new_duplicated_lines_density   = 'Duplicated lines on new code'
    new_security_hotspots_reviewed = 'Security hotspots reviewed'
}

function Format-Value($value, $format) {
    if ($null -eq $value -or $value -eq '') { return '-' }
    switch ($format) {
        'gate'    { if ($value -eq 'OK') { 'Passed' } else { 'FAILED' } }
        'rating'  { [string][char](64 + [int][double]$value) }   # 1.0 -> A ... 5.0 -> E
        'percent' { "$value%" }
        'minutes' { $m = [int]$value; if ($m -ge 480) { '{0:0.#} d' -f ($m / 480) } elseif ($m -ge 60) { '{0:0.#} h' -f ($m / 60) } else { "$m min" } }
        default   { '{0:N0}' -f [int]$value }
    }
}

function Format-Condition($condition) {
    $format = if ($condition.metricKey -like '*rating') { 'rating' } else { 'percent' }
    $operator = if ($condition.comparator -eq 'LT') { '>=' } else { '<=' }
    [pscustomobject]@{
        Condition = if ($conditionNames[$condition.metricKey]) { $conditionNames[$condition.metricKey] } else { $condition.metricKey }
        Actual    = Format-Value $condition.actualValue $format
        Required  = "$operator $(Format-Value $condition.errorThreshold $format)"
        Status    = if ($condition.status -eq 'OK') { 'OK' } else { 'FAILED' }
    }
}

$gate = (Get-Sonar 'qualitygates/project_status' 'projectKey' @{}).projectStatus
$measures = @{}
(Get-Sonar 'measures/component' 'component' @{ metricKeys = ($metrics.Keys -join ',') }).component.measures |
    ForEach-Object { $measures[$_.metric] = $_.value }

$metricRows = foreach ($key in $metrics.Keys) {
    [pscustomobject]@{ Metric = $metrics[$key].Name; Value = Format-Value $measures[$key] $metrics[$key].Format }
}
$conditionRows = @($gate.conditions | ForEach-Object { Format-Condition $_ })

$issueRows = @()
if ($Issues) {
    $found = Get-Sonar 'issues/search' 'componentKeys' @{ resolved = 'false'; facets = 'severities,rules'; ps = 1 }
    $severities = ($found.facets | Where-Object property -eq 'severities').values | Where-Object count -gt 0
    $rules = ($found.facets | Where-Object property -eq 'rules').values | Select-Object -First 8
    $issueRows = @($severities | ForEach-Object { [pscustomobject]@{ Group = 'Severity'; Key = $_.val; Count = $_.count } }) +
                 @($rules | ForEach-Object { [pscustomobject]@{ Group = 'Top rule'; Key = $_.val; Count = $_.count } })
}

$target = if ($PullRequest) { "pull request #$PullRequest" } else { 'main' }
$verdict = Format-Value $gate.status 'gate'

if ($Markdown) {
    "### Code quality (SonarCloud): $verdict"
    ''
    "Latest analysis of $target. [Open the dashboard]($dashboard)"
    ''
    '| Quality Gate condition | Actual | Required | Status |'
    '|---|---:|---:|---|'
    $conditionRows | ForEach-Object { "| $($_.Condition) | $($_.Actual) | $($_.Required) | $($_.Status) |" }
    ''
    '| Metric | Value |'
    '|---|---:|'
    $metricRows | Where-Object Metric -ne 'Quality Gate' | ForEach-Object { "| $($_.Metric) | $($_.Value) |" }
    if ($issueRows) {
        ''
        '| Open issues | | Count |'
        '|---|---|---:|'
        $issueRows | ForEach-Object { "| $($_.Group) | $($_.Key) | $($_.Count) |" }
    }
    ''
}
else {
    $colour = if ($gate.status -eq 'OK') { 'Green' } else { 'Red' }
    Write-Host ''
    Write-Host "SonarCloud Quality Gate ($target): $verdict" -ForegroundColor $colour
    ($conditionRows | Format-Table -AutoSize | Out-String).TrimEnd() | Write-Host
    ($metricRows | Where-Object Metric -ne 'Quality Gate' | Format-Table -AutoSize | Out-String).TrimEnd() | Write-Host
    if ($issueRows) { ($issueRows | Format-Table -AutoSize | Out-String).TrimEnd() | Write-Host }
    Write-Host "`nDashboard: $dashboard"
}

if ($gate.status -ne 'OK') { exit 1 }
