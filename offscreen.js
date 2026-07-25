let recorder;
let audioContext;
let audioChunks = [];

chrome.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
  if (message.action === 'START_CAPTURE') {
    startCapture(message.streamId);
  } else if (message.action === 'STOP_CAPTURE') {
    stopCapture();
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
    const dummyDest = audioContext.createMediaStreamDestination();
    source.connect(dummyDest);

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
      
      // Clean up stream tracks
      stream.getTracks().forEach(t => t.stop());
      if (audioContext) {
        audioContext.close();
      }
    };
    
    recorder.start();
  } catch (error) {
    console.error("Failed to start media capture:", error);
  }
}

function stopCapture() {
  if (recorder && recorder.state !== 'inactive') {
    recorder.stop();
  }
}
