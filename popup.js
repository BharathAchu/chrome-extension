document.addEventListener('DOMContentLoaded', async () => {
  const recordBtn = document.getElementById('recordBtn');
  const btnText = recordBtn.querySelector('.btn-text');
  const statusText = document.getElementById('statusText');
  const visualizer = document.getElementById('visualizer');
  const errorMsg = document.getElementById('errorMsg');
  const bars = visualizer.querySelectorAll('.bar');

  let visualizerPort = null;

  // Check current recording state and subscribe to changes
  chrome.storage.local.get(['isRecording', 'recordingError'], (result) => {
    if (result.recordingError) {
      errorMsg.textContent = result.recordingError;
    }
    setUIRecording(result.isRecording || false);
  });

  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local') {
      if (changes.isRecording) {
        setUIRecording(changes.isRecording.newValue);
      }
      if (changes.recordingError) {
        errorMsg.textContent = changes.recordingError.newValue || '';
      }
    }
  });

  recordBtn.addEventListener('click', async () => {
    errorMsg.textContent = '';
    // Clear the error in storage too when user clicks the button
    chrome.storage.local.set({ recordingError: null });
    
    // Get current tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    if (!tab) {
      errorMsg.textContent = 'No active tab found';
      return;
    }

    if (recordBtn.classList.contains('recording')) {
      // Stop recording
      chrome.runtime.sendMessage({ action: 'STOP_RECORDING' }, (response) => {
        if (response && response.success) {
          setUIRecording(false);
          statusText.textContent = 'Saving recording...';
          setTimeout(() => {
            statusText.textContent = 'Ready to record tab audio';
          }, 2000);
        } else {
          errorMsg.textContent = response?.error || 'Failed to stop recording';
        }
      });
    } else {
      // Start recording
      setUIStarting();
      chrome.runtime.sendMessage({ 
        action: 'START_RECORDING',
        tabId: tab.id
      }, (response) => {
        if (response && response.success) {
          setUIRecording(true);
        } else {
          setUIRecording(false);
          errorMsg.textContent = response?.error || 'Failed to start recording';
        }
      });
    }
  });

  function setUIRecording(isRecording) {
    if (isRecording) {
      recordBtn.classList.add('recording');
      btnText.textContent = 'Stop Recording';
      statusText.textContent = 'Recording in progress...';
      visualizer.classList.add('active');
      connectVisualizer();
    } else {
      recordBtn.classList.remove('recording');
      btnText.textContent = 'Start Recording';
      statusText.textContent = 'Ready to record tab audio';
      visualizer.classList.remove('active');
      disconnectVisualizer();
      resetVisualizerBars();
    }
  }

  function setUIStarting() {
    recordBtn.classList.add('recording');
    btnText.textContent = 'Starting...';
    statusText.textContent = 'Initializing capture...';
  }

  function connectVisualizer() {
    if (visualizerPort) return;
    try {
      visualizerPort = chrome.runtime.connect({ name: 'visualizer' });
      visualizerPort.onMessage.addListener((msg) => {
        if (msg.action === 'VISUALIZER_DATA' && msg.data) {
          updateVisualizer(msg.data);
        }
      });
      visualizerPort.onDisconnect.addListener(() => {
        visualizerPort = null;
        resetVisualizerBars();
      });
    } catch (e) {
      console.error("Failed to connect visualizer port:", e);
    }
  }

  function disconnectVisualizer() {
    if (visualizerPort) {
      visualizerPort.disconnect();
      visualizerPort = null;
    }
  }

  function updateVisualizer(data) {
    bars.forEach((bar, idx) => {
      // Map frequency intensity (0 - 255) to a clean height (8px to 36px)
      const val = data[idx] || 0;
      const height = 8 + (val / 255) * 28;
      bar.style.height = `${height}px`;
    });
  }

  function resetVisualizerBars() {
    bars.forEach((bar) => {
      bar.style.height = '';
    });
  }
});
