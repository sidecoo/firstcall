$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$utf8 = [Text.UTF8Encoding]::new($false)
$log = Join-Path $PSScriptRoot 'mutation.log'
$forge = Join-Path $env:USERPROFILE '.foundry\bin\forge.exe'
if (!(Test-Path $forge)) { $forge = 'forge' }

function Write-MutationLog([string]$Line) {
    [IO.File]::AppendAllText($log, $Line + [Environment]::NewLine, $utf8)
    Write-Output $Line
}

function Invoke-UnitSuite {
    $oldPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $output = & $forge test --match-contract '^FirstcallUnitTest$' --color never 2>&1
    $exit = $LASTEXITCODE
    $ErrorActionPreference = $oldPreference
    return @{ exitCode = $exit; report = ($output -join [Environment]::NewLine) }
}

$mutants = @(
    @('off-by-one clearing tier k*', 'contracts/core/Clearing.sol', 'FHE.sub(s.count, uint8(1))', 's.count'),
    @('wrong rationed denominator (level instead of level-priority)', 'contracts/core/Orders.sol', 'a.level - a.priority', 'a.level'),
    @('refund from need instead of actual escrow', 'contracts/core/Orders.sol', 'FHE.sub(r.escrow, r.payment)', 'FHE.sub(r.need, r.payment)'),
    @('bypass EXECUTING guard on initializeDistribution', 'contracts/FirstcallLauncher.sol', 'if (!_executing || _receivedDistribution) revert NotExecuting();', 'if (_receivedDistribution) revert NotExecuting();'),
    @('relax full-claim batch cap above 6 (15M HCU bound)', 'contracts/core/CallbookBook.sol', 'uint256 public constant MAX_FULL_CLAIM_BATCH = 6;', 'uint256 public constant MAX_FULL_CLAIM_BATCH = 8;'),
    @('disable live Portal liquidity floor recheck', 'contracts/FirstcallLauncher.sol', 'return FirstcallFlapLib.canLaunch(hub, _cfg, quoteUnderlying, lots, price);', 'return true;'),
    @('bypass creator guard on lockSaltEarly', 'contracts/FirstcallLauncher.sol', 'if (msg.sender != creator) revert Unauthorized();', 'if (msg.sender == address(0)) revert Unauthorized();'),
    @('send native value on ERC-20 quote launchTaxTokenV2', 'contracts/FirstcallFlapLib.sol', '(token, pool) = IPortal(hub).launchTaxTokenV2{value: 0}(p, dist, cb);', '(token, pool) = IPortal(hub).launchTaxTokenV2{value: poolQuoteWei}(p, dist, cb);'),
    @('omit ERC-20 quote approval before Portal launchTaxTokenV2', 'contracts/FirstcallFlapLib.sol', 'IERC20(quoteUnderlying).forceApprove(hub, poolQuoteWei);', 'IERC20(quoteUnderlying).forceApprove(hub, 0);')
)

$clean = Invoke-UnitSuite
if ($clean.exitCode -ne 0) { throw $clean.report }
[IO.File]::WriteAllText($log, '', $utf8)
Write-MutationLog ('Baseline | ' + ($clean.report -split '\r?\n' | Where-Object { $_ -match '^Suite result:' }))

foreach ($m in $mutants) {
    $path = (Resolve-Path -LiteralPath $m[1]).Path
    $original = [IO.File]::ReadAllBytes($path)
    $source = $utf8.GetString($original)
    if ([regex]::Matches($source, [regex]::Escape($m[2])).Count -ne 1) {
        throw "Ambiguous or missing mutant target: $($m[0]) in $($m[1])"
    }
    $mutated = $source.Replace($m[2], $m[3])
    try {
        [IO.File]::WriteAllText($path, $mutated, $utf8)
        $run = Invoke-UnitSuite
        $failures = @($run.report -split '\r?\n' | Where-Object { $_ -match '^\[FAIL' } | Select-Object -Unique)
        if ($run.exitCode -eq 0 -or !$failures.Count -or $run.report -notmatch 'Suite result: FAILED') {
            throw "MUTANT SURVIVED: $($m[0])`n$($run.report)"
        }
        Write-MutationLog ("KILLED | $($m[0]) | " + ($failures -join ' | '))
    } finally {
        [IO.File]::WriteAllBytes($path, $original)
        if ([Convert]::ToBase64String([IO.File]::ReadAllBytes($path)) -ne [Convert]::ToBase64String($original)) {
            throw "Restore failed for $($m[1])"
        }
    }
}
Write-MutationLog "All $($mutants.Count) mutants KILLED and all source files restored byte-for-byte."
