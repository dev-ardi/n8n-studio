param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$ArgsList
)
& node "$PSScriptRoot\scripts\worker-ctl.js" @ArgsList
