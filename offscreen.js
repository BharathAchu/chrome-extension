let recorder;
let audioContext;
let audioChunks = [];
let analyser = null;
let dataArray = null;
let visualizerPort = null;
let visualizerInterval = null;

chrome.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
  if (message.action === 'START_CAPTURE') {
    startCapture(message.streamId);
  } else if (message.action === 'STOP_CAPTURE') {
    stopCapture();
  }
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'visualizer') {
    visualizerPort = port;
    startVisualizerUpdates();

    port.onDisconnect.addListener(() => {
      visualizerPort = null;
      stopVisualizerUpdates();
    });
  }
});

async function startCapture(streamId) {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: 'tab',
          chromeMediaSourceId: streamId
        }
      }
    });

    audioContext = new AudioContext();
    const source = audioContext.createMediaStreamSource(stream);

    // Create AnalyserNode for real-time visualizer
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 64; // Gives 32 frequency bins
    const bufferLength = analyser.frequencyBinCount;
    dataArray = new Uint8Array(bufferLength);

    const dummyDest = audioContext.createMediaStreamDestination();
    source.connect(analyser);
    analyser.connect(dummyDest);

    // Track tab closed or navigated
    stream.getAudioTracks().forEach(track => {
      track.onended = () => {
        console.log("Audio track ended (tab closed or navigated). Stopping recording...");
        track.onended = null;
        stopCapture();
      };
    });

    audioChunks = [];
    recorder = new MediaRecorder(dummyDest.stream, { mimeType: 'audio/webm' });
    
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        audioChunks.push(e.data);
      }
    };
    
    recorder.onstop = () => {
      const blob = new Blob(audioChunks, { type: 'audio/webm' });
      const url = URL.createObjectURL(blob);
      
      // Send the blob URL to the background script to handle the download
      chrome.runtime.sendMessage({ 
        action: 'DOWNLOAD_RECORDING', 
        url: url 
      });
      
      // Clean up
      cleanupCapture(stream);
    };
    
    recorder.start();
  } catch (error) {
    console.error("Failed to start media capture:", error);
    chrome.runtime.sendMessage({
      action: 'CAPTURE_FAILED',
      error: error.message || error.toString()
    });
  }
}

function stopCapture() {
  if (recorder && recorder.state !== 'inactive') {
    recorder.stop();
  }
}

function cleanupCapture(stream) {
  // Remove track ended handlers
  if (stream) {
    stream.getAudioTracks().forEach(track => {
      track.onended = null;
      track.stop();
    });
  }

  // Clean up Web Audio nodes
  analyser = null;
  dataArray = null;
  stopVisualizerUpdates();

  if (visualizerPort) {
    visualizerPort.disconnect();
    visualizerPort = null;
  }

  if (audioContext) {
    audioContext.close().catch(console.error);
    audioContext = null;
  }
}

function startVisualizerUpdates() {
  if (visualizerInterval) return;
  visualizerInterval = setInterval(() => {
    if (visualizerPort && analyser) {
      const data = getVisualizerData();
      visualizerPort.postMessage({
        action: 'VISUALIZER_DATA',
        data: data
      });
    }
  }, 50);
}

function stopVisualizerUpdates() {
  if (visualizerInterval) {
    clearInterval(visualizerInterval);
    visualizerInterval = null;
  }
}

function getVisualizerData() {
  if (!analyser || !dataArray) return [0, 0, 0, 0, 0];
  analyser.getByteFrequencyData(dataArray);

  const totalBins = dataArray.length;
  const barCount = 5;
  const bars = [0, 0, 0, 0, 0];

  const groupings = [
    { start: 0, end: Math.floor(totalBins * 0.08) },
    { start: Math.ceil(totalBins * 0.08), end: Math.floor(totalBins * 0.2) },
    { start: Math.ceil(totalBins * 0.2), end: Math.floor(totalBins * 0.4) },
    { start: Math.ceil(totalBins * 0.4), end: Math.floor(totalBins * 0.7) },
    { start: Math.ceil(totalBins * 0.7), end: totalBins - 1 }
  ];

  for (let i = 0; i < barCount; i++) {
    const group = groupings[i];
    let sum = 0;
    let count = 0;
    for (let j = group.start; j <= group.end; j++) {
      if (j < totalBins) {
        sum += dataArray[j];
        count++;
      }
    }
    bars[i] = count > 0 ? sum / count : 0;
  }

  return bars;
}
