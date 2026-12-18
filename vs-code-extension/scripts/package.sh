#!/bin/sh
set -eu

extension=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
metadata() {
    sed -n "s/^  \"$1\": \"\([^\"]*\)\"[,]*\$/\1/p" "$extension/package.json"
}
name=$(metadata name)
publisher=$(metadata publisher)
version=$(metadata version)
engine=$(sed -n 's/^    "vscode": "\([^"]*\)"$/\1/p' "$extension/package.json")
output=${1:-"$PWD/$name-$version.vsix"}
case $output in /*) ;; *) output="$PWD/$output";; esac
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
trap 'exit 1' HUP INT TERM
mkdir "$stage/extension"
cd "$extension"
cp -R package.json README.md language-configuration.json syntaxes extension.js launch.js debug "$stage/extension/"
cat > "$stage/extension.vsixmanifest" <<MANIFEST
<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
  <Metadata>
    <Identity Language="en-US" Id="$name" Version="$version" Publisher="$publisher"/>
    <DisplayName>AmLang</DisplayName>
    <Description xml:space="preserve">AmLang syntax highlighting and native debugging.</Description>
    <Categories>Programming Languages,Debuggers</Categories>
    <Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="$engine"/></Properties>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/>
  </Assets>
</PackageManifest>
MANIFEST
cat > "$stage/[Content_Types].xml" <<'TYPES'
<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="vsixmanifest" ContentType="text/xml"/>
  <Default Extension="json" ContentType="application/json"/>
  <Default Extension="js" ContentType="application/javascript"/>
  <Default Extension="md" ContentType="text/markdown"/>
  <Default Extension="py" ContentType="text/plain"/>
</Types>
TYPES
cd "$stage"
zip -q -r package.vsix extension.vsixmanifest '[Content_Types].xml' extension -x '*/__pycache__/*'
mv package.vsix "$output"
printf '%s\n' "$output"
