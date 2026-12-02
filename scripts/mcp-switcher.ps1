# LiveSpark Supabase MCP Switcher for Windows
# This script activates the LiveSpark Supabase MCP server in Claude

param(
    [Parameter()]
    [ValidateSet("activate", "deactivate", "status")]
    [string]$Action = "activate"
)

$settingsPath = "$env:USERPROFILE\.claude\settings.local.json"
$backupPath = "$env:USERPROFILE\.claude\settings.local.backup.json"
$projectMcpPath = "$PSScriptRoot\..\.claude\mcp-config.json"
$mcpServerKey = "LiveSpark Supabase MCP"

function Get-CurrentSettings {
    if (Test-Path $settingsPath) {
        return Get-Content $settingsPath -Raw | ConvertFrom-Json
    }
    return @{
        permissions = @{
            allow = @("WebFetch(domain:docs.anthropic.com)")
            deny = @()
        }
    }
}

function Save-Settings($settings) {
    $settings | ConvertTo-Json -Depth 10 | Set-Content $settingsPath -Encoding UTF8
}

function Activate-LiveSparkMCP {
    Write-Host "Activating LiveSpark Supabase MCP..." -ForegroundColor Green
    
    # Load project MCP config
    if (-not (Test-Path $projectMcpPath)) {
        Write-Host "Error: Project MCP config not found at $projectMcpPath" -ForegroundColor Red
        exit 1
    }
    
    $projectConfig = Get-Content $projectMcpPath -Raw | ConvertFrom-Json
    
    # Load current settings
    $settings = Get-CurrentSettings
    
    # Backup current settings
    $settings | ConvertTo-Json -Depth 10 | Set-Content $backupPath -Encoding UTF8
    
    # Add LiveSpark Supabase MCP server
    if (-not $settings.mcpServers) {
        $settings | Add-Member -NotePropertyName "mcpServers" -NotePropertyValue @{} -Force
    }
    
    $settings.mcpServers.$mcpServerKey = $projectConfig.mcpServers.$mcpServerKey
    
    # Save updated settings
    Save-Settings $settings
    
    Write-Host "✅ LiveSpark Supabase MCP activated!" -ForegroundColor Green
    Write-Host "   Project: LiveSpark" -ForegroundColor Cyan
    Write-Host "   URL: $($projectConfig.mcpServers.$mcpServerKey.url)" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "⚠️  Please restart Claude for changes to take effect" -ForegroundColor Yellow
}

function Deactivate-LiveSparkMCP {
    Write-Host "Deactivating LiveSpark Supabase MCP..." -ForegroundColor Yellow
    
    $settings = Get-CurrentSettings
    
    if ($settings.mcpServers -and $settings.mcpServers.$mcpServerKey) {
        $settings.mcpServers.PSObject.Properties.Remove($mcpServerKey)
        
        # Remove mcpServers property if empty
        if ($settings.mcpServers.PSObject.Properties.Count -eq 0) {
            $settings.PSObject.Properties.Remove("mcpServers")
        }
        
        Save-Settings $settings
        Write-Host "✅ LiveSpark Supabase MCP deactivated!" -ForegroundColor Green
        Write-Host "⚠️  Please restart Claude for changes to take effect" -ForegroundColor Yellow
    } else {
        Write-Host "LiveSpark Supabase MCP is not currently active" -ForegroundColor Gray
    }
}

function Show-Status {
    $settings = Get-CurrentSettings
    
    Write-Host "`n=== MCP Server Status ===" -ForegroundColor Cyan
    
    if ($settings.mcpServers) {
        $servers = $settings.mcpServers.PSObject.Properties.Name
        if ($servers.Count -gt 0) {
            Write-Host "Active MCP Servers:" -ForegroundColor Green
            foreach ($server in $servers) {
                if ($server -eq $mcpServerKey) {
                    Write-Host "  • $server (LiveSpark Project) ✅" -ForegroundColor Green
                } else {
                    Write-Host "  • $server" -ForegroundColor Gray
                }
            }
        } else {
            Write-Host "No MCP servers currently active" -ForegroundColor Gray
        }
    } else {
        Write-Host "No MCP servers currently active" -ForegroundColor Gray
    }
    
    Write-Host ""
}

# Main execution
switch ($Action) {
    "activate" {
        Activate-LiveSparkMCP
    }
    "deactivate" {
        Deactivate-LiveSparkMCP
    }
    "status" {
        Show-Status
    }
}
