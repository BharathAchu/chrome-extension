async function setupOffscreenDocument(path) {
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(path)]
  });

  if (existingContexts.length > 0) {
    return;
  }

  await chrome.offscreen.createDocument({
    url: path,
    reasons: ['USER_MEDIA'],
    justification: 'Recording audio from the active tab'
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'START_RECORDING') {
    startRecording(message.tabId)
      .then(() => sendResponse({ success: true }))
      .catch(err => {
        console.error("Failed to start recording:", err);
        // Ensure state is updated when starting fails
        chrome.storage.local.set({ isRecording: false, recordingError: err.toString() });
        sendResponse({ success: false, error: err.toString() });
      });
    return true; // Keep message channel open for async response
  } else if (message.action === 'STOP_RECORDING') {
    stopRecording()
      .then(() => sendResponse({ success: true }))
      .catch(err => {
        console.error("Failed to stop recording:", err);
        sendResponse({ success: false, error: err.toString() });
      });
    return true;
  } else if (message.action === 'GET_STATUS') {
    chrome.storage.local.get(['isRecording'], (result) => {
      sendResponse({ isRecording: result.isRecording || false });
    });
    return true;
  } else if (message.action === 'DOWNLOAD_RECORDING') {
    chrome.storage.local.set({ isRecording: false });
    chrome.downloads.download({
      url: message.url,
      filename: `recording_${new Date().getTime()}.webm`,
      saveAs: true
    }, () => {
      // Close the offscreen document now that the download is initiated
      chrome.offscreen.closeDocument().catch(console.error);
    });
  } else if (message.action === 'CAPTURE_FAILED') {
    handleCaptureFailed(message.error);
  }
});

async function startRecording(tabId) {
  const data = await chrome.storage.local.get(['isRecording']);
  if (data.isRecording) return;
  
  // Clear any existing error state
  await chrome.storage.local.set({ recordingError: null });

  await setupOffscreenDocument('offscreen.html');
  
  // Get stream ID for the target tab
  const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
  
  // Send message to offscreen document to start recording
  chrome.runtime.sendMessage({
    action: 'START_CAPTURE',
    streamId: streamId
  });
  
  await chrome.storage.local.set({ isRecording: true });
}

async function stopRecording() {
  const data = await chrome.storage.local.get(['isRecording']);
  if (!data.isRecording) return;
  
  // Tell offscreen document to stop recording
  chrome.runtime.sendMessage({
    action: 'STOP_CAPTURE'
  });
}

function handleCaptureFailed(errorMsg) {
  chrome.storage.local.set({
    isRecording: false,
    recordingError: errorMsg || 'Capture failed'
  });
  chrome.offscreen.closeDocument().catch(console.error);
}
