document.addEventListener('DOMContentLoaded', async () => {
  const recordBtn = document.getElementById('recordBtn');
  const btnText = recordBtn.querySelector('.btn-text');
  const statusText = document.getElementById('statusText');
  const visualizer = document.getElementById('visualizer');
  const errorMsg = document.getElementById('errorMsg');

  // Check current recording state and subscribe to changes
  chrome.storage.local.get(['isRecording'], (result) => {
    setUIRecording(result.isRecording || false);
  });

  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local' && changes.isRecording) {
      setUIRecording(changes.isRecording.newValue);
    }
  });

  recordBtn.addEventListener('click', async () => {
    errorMsg.textContent = '';
    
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
    } else {
      recordBtn.classList.remove('recording');
      btnText.textContent = 'Start Recording';
      statusText.textContent = 'Ready to record tab audio';
      visualizer.classList.remove('active');
    }
  }

  function setUIStarting() {
    recordBtn.classList.add('recording');
    btnText.textContent = 'Starting...';
    statusText.textContent = 'Initializing capture...';
  }
});
