import { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play } from 'lucide-react';

interface VoiceNotePlayerProps {
  src: string;
  mine: boolean;
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function VoiceNotePlayer({ src, mine }: VoiceNotePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState<1 | 1.5 | 2>(1);

  useEffect(() => {
    const audio = new Audio(src);
    audioRef.current = audio;

    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onTime = () => setCurrentTime(audio.currentTime);
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('durationchange', onLoaded);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.pause();
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('durationchange', onLoaded);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnded);
      audioRef.current = null;
    };
  }, [src]);

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio.playbackRate = rate;
      void audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  }

  function cycleRate() {
    const next: 1 | 1.5 | 2 = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  }

  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="flex items-center gap-2.5 min-w-[210px] sm:min-w-[240px] py-1"
    >
      <button
        type="button"
        onClick={togglePlay}
        className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 text-white shadow-xs transition cursor-pointer ${
          mine
            ? 'bg-[#008069] hover:bg-[#017561] dark:bg-[#00a884]'
            : 'bg-[#00a884] hover:bg-[#008f72]'
        }`}
        title={playing ? 'Pause voice note' : 'Play voice note'}
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0 space-y-1">
        <div
          onClick={(e) => {
            const audio = audioRef.current;
            if (!audio || duration <= 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            audio.currentTime = ratio * duration;
            setCurrentTime(audio.currentTime);
          }}
          className="h-2 rounded-full bg-black/15 dark:bg-white/20 overflow-hidden cursor-pointer relative"
        >
          <div
            className="h-full bg-[#008069] dark:bg-[#53bdeb] transition-all duration-75"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div
          className={`flex items-center justify-between text-[10px] ${
            mine ? 'text-[#54656f] dark:text-[#aebac1]' : 'text-[#667781] dark:text-[#8696a0]'
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <Mic className="w-3 h-3 text-[#00a884]" />
            {formatDuration(playing || currentTime > 0 ? currentTime : duration)}
          </span>
          <button
            type="button"
            onClick={cycleRate}
            className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10 font-semibold cursor-pointer"
          >
            {rate}x
          </button>
        </div>
      </div>
    </div>
  );
}
