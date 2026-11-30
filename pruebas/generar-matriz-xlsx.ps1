$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$projectRoot = Split-Path -Parent $PSScriptRoot
$directory = Join-Path $projectRoot 'documentacion/pruebas'
$rows = Get-Content -LiteralPath (Join-Path $directory 'Matriz_Pruebas.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$columns = @($rows[0].PSObject.Properties.Name)
function Escape-Xml([string]$text) { return [System.Security.SecurityElement]::Escape($text) }
function Column-Name([int]$number) {
    $result = ''
    while ($number -gt 0) { $number--; $result = [char](65 + $number % 26) + $result; $number = [math]::Floor($number / 26) }
    return $result
}
function Worksheet($items, $headers, [bool]$filter) {
    $sheet = [System.Text.StringBuilder]::new()
    [void]$sheet.Append('<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>')
    for ($i=1; $i -le $headers.Count; $i++) { $width = if ($i -eq 1) { 16 } elseif ($i -eq 5 -or $i -eq 8 -or $i -eq 10) { 60 } else { 35 }; [void]$sheet.Append("<col min=`"$i`" max=`"$i`" width=`"$width`" customWidth=`"1`"/>") }
    [void]$sheet.Append('</cols><sheetData>')
    for ($r=0; $r -le $items.Count; $r++) {
        $number = $r + 1
        [void]$sheet.Append("<row r=`"$number`" ht=`"72`" customHeight=`"1`">")
        for ($c=0; $c -lt $headers.Count; $c++) {
            $value = if ($r -eq 0) { $headers[$c] } else { $items[$r-1].($headers[$c]) }
            $style = if ($r -eq 0) { 1 } else { 0 }
            $address = (Column-Name ($c+1)) + $number
            [void]$sheet.Append("<c r=`"$address`" s=`"$style`" t=`"inlineStr`"><is><t xml:space=`"preserve`">$(Escape-Xml $value)</t></is></c>")
        }
        [void]$sheet.Append('</row>')
    }
    [void]$sheet.Append('</sheetData>')
    if ($filter) { [void]$sheet.Append("<autoFilter ref=`"A1:$((Column-Name $headers.Count))$($items.Count+1)`"/>") }
    [void]$sheet.Append('</worksheet>')
    return $sheet.ToString()
}
$summary = @($rows | Group-Object Estado | ForEach-Object { [pscustomobject]@{ Estado=$_.Name; Casos=$_.Count; Alcance='Resultado del escenario; no constituye aceptación integral.' } })
$guide = @(
    [pscustomobject]@{ Campo='Alcance'; Detalle='Distribución Control_PPP. La copia de distribución no fue modificada.' },
    [pscustomobject]@{ Campo='Trazabilidad'; Detalle='Referencia parcial a requisitos del SRS; no demuestra todos los criterios asociados.' },
    [pscustomobject]@{ Campo='APROBADA'; Detalle='Escenario ejecutado y aserciones satisfechas.' },
    [pscustomobject]@{ Campo='PARCIAL'; Detalle='Se ejecutaron verificaciones reales indicadas en Obtenido; faltan partes del escenario amplio.' },
    [pscustomobject]@{ Campo='OMITIDA'; Detalle='Test Oracle existente deshabilitado por condición de entorno. No verificado.' },
    [pscustomobject]@{ Campo='NO EJECUTADA'; Detalle='Escenario planificado de integración real, carga o aceptación. Sin evidencia.' },
    [pscustomobject]@{ Campo='Fuente y Caso'; Detalle='Permiten encontrar datos y aserciones exactas en el código; JUnit y JSON contienen resultados.' },
    [pscustomobject]@{ Campo='Filtros'; Detalle='Primera fila fija y filtros por requisito, módulo, nivel y estado.' },
    [pscustomobject]@{ Campo='Reproducción'; Detalle='Consultar Reporte_Pruebas.html y pruebas/Ejecutar_Pruebas.html.' }
)
$entries = @{}
$entries['[Content_Types].xml'] = '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'
$entries['_rels/.rels'] = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
$entries['xl/workbook.xml'] = '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Matriz" sheetId="1" r:id="rId1"/><sheet name="Resumen" sheetId="2" r:id="rId2"/><sheet name="Criterios" sheetId="3" r:id="rId3"/></sheets></workbook>'
$entries['xl/_rels/workbook.xml.rels'] = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'
$entries['xl/styles.xml'] = '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="12"/><name val="Calibri"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF3C7E40"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
$entries['xl/worksheets/sheet1.xml'] = Worksheet $rows $columns $true
$entries['xl/worksheets/sheet2.xml'] = Worksheet $summary @('Estado','Casos','Alcance') $true
$entries['xl/worksheets/sheet3.xml'] = Worksheet $guide @('Campo','Detalle') $false
$destination = Join-Path $directory 'Matriz_Pruebas.xlsx'
$stream = [System.IO.File]::Open($destination, [System.IO.FileMode]::Create)
$zip = [System.IO.Compression.ZipArchive]::new($stream,[System.IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($name in $entries.Keys) {
        $entry = $zip.CreateEntry($name)
        $writer = [System.IO.StreamWriter]::new($entry.Open(), [System.Text.UTF8Encoding]::new($false))
        try { $writer.Write($entries[$name]) } finally { $writer.Dispose() }
    }
} finally { $zip.Dispose(); $stream.Dispose() }
$check = [System.IO.Compression.ZipFile]::OpenRead($destination)
try { foreach ($entry in $check.Entries) { $reader = [System.IO.StreamReader]::new($entry.Open()); try { [xml]$xmlCheck=$reader.ReadToEnd() } finally { $reader.Dispose() } } } finally { $check.Dispose() }
Write-Output "Excel generado y XML validado: $($rows.Count) casos, tres hojas."
