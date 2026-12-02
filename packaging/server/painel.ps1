$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$dataRoot=Join-Path $env:ProgramData 'RestauranteGrupo9'
$configPath=Join-Path $dataRoot 'servidor.json'
$form=New-Object Windows.Forms.Form
$form.Text='Restaurante — Servidor'; $form.Size=New-Object Drawing.Size(700,570); $form.StartPosition='CenterScreen'
$status=New-Object Windows.Forms.Label; $status.SetBounds(25,20,640,130); $form.Controls.Add($status)
$credentials=New-Object Windows.Forms.TextBox; $credentials.SetBounds(25,315,630,140); $credentials.Multiline=$true; $credentials.ReadOnly=$true; $credentials.ScrollBars='Vertical'; $form.Controls.Add($credentials)
$label=New-Object Windows.Forms.Label; $label.Text='Número da mesa para a credencial do tablet:'; $label.SetBounds(25,240,620,25); $form.Controls.Add($label)
$mesa=New-Object Windows.Forms.NumericUpDown; $mesa.Minimum=1; $mesa.Maximum=100000; $mesa.SetBounds(25,270,100,28); $form.Controls.Add($mesa)
function Atualizar {
    $api=Get-Service RestauranteApi -ErrorAction SilentlyContinue; $db=Get-Service RestauranteMySQL -ErrorAction SilentlyContinue
    $state='Servidor indisponível'; try {$r=Invoke-RestMethod 'http://127.0.0.1:3333/api/ready' -TimeoutSec 2; if($r.database -eq 'connected'){$state='Pronto para atender'}}catch{}
    $addresses=Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {$_.IPAddress -match '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)'} | ForEach-Object {'http://'+$_.IPAddress+':3333/api'}
    $status.Text="$state`r`nAPI: $($api.Status) | Banco: $($db.Status)`r`nNeste PC: http://127.0.0.1:3333/api`r`nNa rede: $($addresses -join ' | ')`r`nFechar este painel mantém o servidor ligado."
}
function Botao($text,$x,$y,$action) { $b=New-Object Windows.Forms.Button; $b.Text=$text; $b.SetBounds($x,$y,195,38); $b.Add_Click($action); $form.Controls.Add($b) }
Botao 'Ligar servidor' 25 160 { try {Start-Service RestauranteMySQL; Start-Service RestauranteApi; Atualizar}catch{[Windows.Forms.MessageBox]::Show($_.Exception.Message)} }
Botao 'Parar servidor' 240 160 { if([Windows.Forms.MessageBox]::Show('Todos os aplicativos perderão a conexão. Parar?','Servidor','YesNo') -eq 'Yes'){try{Stop-Service RestauranteApi; Stop-Service RestauranteMySQL; Atualizar}catch{[Windows.Forms.MessageBox]::Show($_.Exception.Message)}} }
Botao 'Atualizar estado' 455 160 {Atualizar}
Botao 'Reiniciar servidor' 25 200 { if([Windows.Forms.MessageBox]::Show('A conexão dos aplicativos será interrompida por alguns segundos. Continuar?','Servidor','YesNo') -eq 'Yes'){try{Restart-Service RestauranteApi; Atualizar}catch{[Windows.Forms.MessageBox]::Show($_.Exception.Message)}} }
Botao 'Ver diagnóstico' 240 200 { try { $files=Get-ChildItem (Join-Path $dataRoot 'logs') -Filter '*.log' | Sort-Object LastWriteTime -Descending | Select-Object -First 2; $credentials.Text=($files | ForEach-Object { $_.Name+"`r`n"+((Get-Content -LiteralPath $_.FullName -Tail 8) -join "`r`n") }) -join "`r`n`r`n" }catch{[Windows.Forms.MessageBox]::Show('Nenhum diagnóstico disponível.')} }
Botao 'Credencial Recepção' 240 270 { try {$c=Get-Content -LiteralPath $configPath -Raw|ConvertFrom-Json; $credentials.Text="Recepção (cole no campo Credencial de instalação):`r`n$($c.recepcaoToken)"}catch{[Windows.Forms.MessageBox]::Show('Instalação não configurada.')} }
Botao 'Credencial tablet' 455 270 {
    try {
        $c=Get-Content -LiteralPath $configPath -Raw|ConvertFrom-Json; $numero=[int]$mesa.Value
        $mesas=Invoke-RestMethod 'http://127.0.0.1:3333/api/mesas' -Headers @{Authorization="Bearer $($c.recepcaoToken)"}
        $selecionada=$mesas|Where-Object {$_.numero -eq $numero}|Select-Object -First 1
        if (!$selecionada) { throw 'Mesa não encontrada. Cadastre a mesa na Administração.' }
        $id=([int]$selecionada.idMesa).ToString()
        $value=$c.mesas.PSObject.Properties[$id]
        if (!$value) {
            if([Windows.Forms.MessageBox]::Show('Cadastrar este tablet reinicia a API por alguns segundos. Continuar?','Tablet','YesNo') -ne 'Yes'){return}
            $bytes=New-Object byte[] 32; $rng=[Security.Cryptography.RandomNumberGenerator]::Create(); try{$rng.GetBytes($bytes)}finally{$rng.Dispose()}
            $token=([BitConverter]::ToString($bytes)).Replace('-','').ToLowerInvariant()
            $c.mesas|Add-Member -NotePropertyName $id -NotePropertyValue $token
            $c|ConvertTo-Json -Depth 5|Set-Content -LiteralPath ($configPath+'.tmp') -Encoding UTF8
            Move-Item -LiteralPath ($configPath+'.tmp') -Destination $configPath -Force
            Restart-Service RestauranteApi
        } else {$token=$value.Value}
        $credentials.Text="Tablet da mesa $numero (cole no app Mesa):`r`n$token`r`nA troca de mesa continua pelo código já existente no aplicativo."
    }catch{[Windows.Forms.MessageBox]::Show($_.Exception.Message)}
}
Botao 'Limpar credencial da tela' 25 465 {$credentials.Clear()}
$form.Add_Shown({Atualizar}); [void]$form.ShowDialog()
