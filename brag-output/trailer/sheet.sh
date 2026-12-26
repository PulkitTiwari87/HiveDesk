# bash sheet.sh out.jpg cols t...
o=$1; c=$2; shift 2; i=""; for t in "$@"; do i="$i -i stills/$t.jpg"; done
n=$#; f=""; for k in $(seq 0 $((n-1))); do f="$f[$k]scale=960:-1[s$k];"; done; for k in $(seq 0 $((n-1))); do f="$f[s$k]"; done
ffmpeg -v error -y $i -filter_complex "${f}concat=n=$n:v=1,tile=${c}x$(( (n+c-1)/c ))" -frames:v 1 $o
