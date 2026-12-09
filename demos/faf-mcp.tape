# faf-mcp in Grok Build (the Cursor CLI), a real run. From the repo root:
#   vhs demos/faf-mcp.tape
# Trust /tmp/acme-orders once first (run demos/bin/cursor-agent there, press y).
# The README's GIF has the model's waits cut with ffmpeg (trim + concat).
Output demos/faf-mcp.gif
Set FontSize 16
Set Width 1240
Set Height 640
Set Theme Dracula
Set Padding 18
Set PlaybackSpeed 3.0
Set WaitTimeout 300s
Hide
Type "sh demos/setup-acme.sh && export PATH=$PWD/demos/bin:$PATH && cd /tmp/acme-orders && clear"
Enter
Sleep 3s
Show
Type "cursor-agent"
Enter
Wait+Screen /Welcome to the new Grok Build/
Sleep 2s
Type "Use FAF to create project.faf for this repo and score it"
Sleep 1s
Enter
Wait+Screen /Worked for/
Sleep 6s
Type "Confirm both, then write every agent's context file"
Sleep 1s
Enter
Sleep 150s
Sleep 8s
