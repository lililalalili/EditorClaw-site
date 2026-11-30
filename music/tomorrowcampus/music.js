(() => {
  "use strict";

  const audio = document.getElementById("campus-audio");
  const toggle = document.getElementById("play-toggle");
  const label = document.getElementById("play-label");
  const status = document.getElementById("player-status");
  const card = document.querySelector(".player-card");
  const current = document.getElementById("playback-current");
  const durations = document.querySelectorAll("[data-audio-duration]");
  const segments = Array.from(document.querySelectorAll("[data-seek]"));
  const hint = document.getElementById("seek-hint");
  if (!audio || !toggle || !label || !status) return;

  const playIcon = toggle.querySelector(".play-icon");
  const pauseIcon = toggle.querySelector(".pause-icon");
  let requestId = 0;
  let pendingPlay = false;
  let hasError = false;

  const formatTime = (seconds) => {
    const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
    return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
  };

  const setStatus = (message, isError = false) => {
    status.textContent = message;
    status.classList.toggle("is-error", isError);
  };

  const syncButton = () => {
    const active = !audio.paused && !audio.ended;
    const showPause = active || pendingPlay;
    toggle.setAttribute("aria-pressed", String(active));
    label.textContent = pendingPlay ? "取消加载" : active ? "暂停配乐" : audio.ended ? "重播配乐" : "播放配乐";
    if (playIcon) playIcon.toggleAttribute("hidden", showPause);
    if (pauseIcon) pauseIcon.toggleAttribute("hidden", !showPause);
    if (card) card.classList.toggle("is-playing", active);
  };

  const updatePosition = () => {
    if (current) current.textContent = formatTime(audio.currentTime);
    segments.forEach((segment, index) => {
      const start = Number(segment.dataset.seek);
      const end = Number(segment.dataset.end);
      const active = audio.currentTime >= start && (audio.currentTime < end || index === segments.length - 1);
      segment.classList.toggle("is-active", active && !hasError && audio.readyState > 0);
      if (active && !hasError && audio.readyState > 0) segment.setAttribute("aria-current", "step");
      else segment.removeAttribute("aria-current");
    });
  };

  const updateMetadata = () => {
    const ready = Number.isFinite(audio.duration) && audio.duration > 0;
    if (ready) {
      hasError = false;
      durations.forEach((element) => { element.textContent = formatTime(audio.duration); });
    }
    segments.forEach((segment) => { segment.disabled = !ready || hasError; });
    if (hint) hint.hidden = !ready || hasError;
    updatePosition();
  };

  const showAudioError = () => {
    hasError = true;
    pendingPlay = false;
    requestId += 1;
    audio.pause();
    segments.forEach((segment) => { segment.disabled = true; });
    if (hint) hint.hidden = true;
    setStatus("暂时无法加载音频。可重试播放，或下载 MP3 后收听。", true);
    syncButton();
    updatePosition();
  };

  toggle.addEventListener("click", async () => {
    if (pendingPlay || (!audio.paused && !audio.ended)) {
      requestId += 1;
      pendingPlay = false;
      audio.pause();
      syncButton();
      if (!hasError) setStatus("已暂停，可继续播放。");
      return;
    }

    const thisRequest = ++requestId;
    pendingPlay = true;
    if (hasError || audio.error) {
      hasError = false;
      audio.load();
    }
    if (audio.ended) audio.currentTime = 0;
    setStatus("正在加载音频…");
    syncButton();

    try {
      await audio.play();
      if (thisRequest !== requestId) return;
      pendingPlay = false;
      syncButton();
    } catch (error) {
      if (thisRequest !== requestId) return;
      pendingPlay = false;
      syncButton();
      if (error && error.name === "AbortError") {
        setStatus("已暂停，可继续播放。");
      } else if (error && error.name === "NotAllowedError") {
        setStatus("播放未能开始。请再次点击播放，或使用下方音频播放器。", true);
      } else {
        setStatus("播放未能开始。请重试，或下载 MP3 后收听。", true);
      }
    }
  });

  audio.addEventListener("play", () => {
    pendingPlay = false;
    hasError = false;
    syncButton();
  });
  audio.addEventListener("playing", () => {
    pendingPlay = false;
    hasError = false;
    syncButton();
    setStatus("正在播放《未来校园》。");
  });
  audio.addEventListener("pause", () => {
    pendingPlay = false;
    syncButton();
    if (!hasError && !audio.ended) setStatus("已暂停，可继续播放。");
  });
  audio.addEventListener("ended", () => {
    pendingPlay = false;
    syncButton();
    updatePosition();
    setStatus("播放结束，可以再听一次。");
  });
  audio.addEventListener("waiting", () => {
    if (!audio.paused && !hasError) setStatus("音频缓冲中，请稍候…");
  });
  audio.addEventListener("loadedmetadata", updateMetadata);
  audio.addEventListener("durationchange", updateMetadata);
  audio.addEventListener("timeupdate", updatePosition);
  audio.addEventListener("error", showAudioError);
  const source = audio.querySelector("source");
  if (source) source.addEventListener("error", showAudioError);

  segments.forEach((segment) => {
    segment.addEventListener("click", () => {
      if (segment.disabled || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
      const target = Math.min(Number(segment.dataset.seek), Math.max(0, audio.duration - 0.05));
      try {
        audio.currentTime = target;
        updatePosition();
        setStatus(audio.paused ? `已定位至 ${formatTime(target)}，点击播放开始。` : `已定位至 ${formatTime(target)}，继续播放。`);
      } catch {
        setStatus("暂时无法跳转，请使用音频播放器的进度条。");
      }
    });
  });

  toggle.hidden = false;
  syncButton();
  if (audio.error) showAudioError();
  else if (audio.readyState > 0) updateMetadata();
})();

const filmPlayer = document.querySelector("#film video");
const soundtrackPlayer = document.getElementById("campus-audio");
if (filmPlayer && soundtrackPlayer) {
  filmPlayer.addEventListener("play", () => soundtrackPlayer.pause());
  soundtrackPlayer.addEventListener("play", () => filmPlayer.pause());
}
