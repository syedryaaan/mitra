import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../src/App';

describe('MandiMitra End-to-End UI & Voice Flows', () => {
  let originalSpeechRecognition;
  let originalMediaDevices;
  let mockRec;

  beforeEach(() => {
    originalSpeechRecognition = window.SpeechRecognition;
    originalMediaDevices = navigator.mediaDevices;

    mockRec = {
      lang: '',
      continuous: false,
      interimResults: true,
      maxAlternatives: 1,
      start: vi.fn(() => {
        mockRec.onstart?.();
      }),
      stop: vi.fn(() => {
        mockRec.onend?.();
      }),
      abort: vi.fn(),
      onstart: null,
      onresult: null,
      onerror: null,
      onend: null,
      onnomatch: null,
    };

    window.SpeechRecognition = function MockSpeechRecognition() {
      return mockRec;
    };
  });

  afterEach(() => {
    window.SpeechRecognition = originalSpeechRecognition;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: originalMediaDevices,
    });
  });

  it('supports Hindi, Telugu, and English language selection and updates UI labels', async () => {
    window.history.pushState({}, '', '/language');
    render(<App />);

    // Select Telugu
    fireEvent.click(screen.getByText('తెలుగు'));
    expect(screen.getByText('మీ ఇష్టమైన భాషను ఎంచుకోండి')).toBeInTheDocument();

    // Select Hindi
    fireEvent.click(screen.getByText('हिंदी'));
    expect(screen.getByText('अपनी पसंदीदा भाषा चुनें')).toBeInTheDocument();

    // Select English & Try Demo
    fireEvent.click(screen.getAllByText('English')[0]);
    expect(screen.getByText('Choose Your Preferred Language')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Try Demo/i }));
    await waitFor(() => {
      expect(screen.getByText('₹71,500.00')).toBeInTheDocument();
    });
    expect(screen.getByText('₹70,050.00')).toBeInTheDocument();
    expect(screen.getByText('₹11,750.00')).toBeInTheDocument();
  });

  it('supports Siri-like Voice Assistant with mic orb, multi-turn corrections, live draft card, financial queries, and clear chat', async () => {
    window.history.pushState({}, '', '/language');
    render(<App />);

    fireEvent.click(screen.getAllByText('English')[0]);
    fireEvent.click(screen.getByRole('button', { name: /Try Demo/i }));

    await waitFor(() => {
      expect(screen.getByText('Record New Sale')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('Record New Sale'));

    await waitFor(() => {
      expect(screen.getByText('MandiMitra AI Companion')).toBeInTheDocument();
    });

    // Tap Voice Orb Session 1: Casual greeting/joke works cleanly, then tap Session 2 for Crop Sale
    const micOrb = screen.getByRole('button', { name: /Tap to speak/i });
    fireEvent.click(micOrb);

    await waitFor(() => {
      expect(screen.getByText(/Listening\.\.\./i)).toBeInTheDocument();
    });

    mockRec.onresult({
      results: [
        Object.assign([{ transcript: 'Tell me a joke' }], {
          isFinal: true,
        }),
      ],
    });
    fireEvent.click(screen.getAllByRole('button', { name: /Stop Recording/i })[0]);

    await waitFor(() => {
      expect(screen.getAllByText(/scarecrow|mandi/i).length).toBeGreaterThan(0);
    });

    // Tap Voice Orb Session 2 (consecutively after Session 1!) to record a crop sale
    fireEvent.click(screen.getByRole('button', { name: /Tap to Interrupt|Tap to speak/i }));
    await waitFor(() => {
      expect(screen.getByText(/Listening\.\.\./i)).toBeInTheDocument();
    });

    mockRec.onresult({
      results: [
        Object.assign([{ transcript: 'Namaste MandiMitra, I sold 20 quintals of wheat' }], {
          isFinal: true,
        }),
      ],
    });
    fireEvent.click(screen.getAllByRole('button', { name: /Stop Recording/i })[0]);

    // Assistant asks for selling price and updates live Draft Card
    await waitFor(() => {
      expect(screen.getAllByText(/What selling price did you get per Quintal/i).length).toBeGreaterThan(0);
    });
    expect(screen.getByText('Transaction Summary')).toBeInTheDocument();

    const input = screen.getByPlaceholderText(/Or type \/ test what you would speak/i);
    fireEvent.change(input, { target: { value: '2200 rupees per quintal' } });
    fireEvent.click(screen.getByRole('button', { name: /^Process$/i }));

    await waitFor(() => {
      expect(screen.getAllByText(/transport charges or mandi fees/i).length).toBeGreaterThan(0);
    });

    // Contextual transport deduction + replacement ("Make it 300 instead")
    fireEvent.change(input, { target: { value: 'Add 500 rupees transport charge' } });
    fireEvent.click(screen.getByRole('button', { name: /^Process$/i }));
    await waitFor(() => {
      expect(screen.getByText('-₹500.00')).toBeInTheDocument();
    });

    fireEvent.change(input, { target: { value: 'Make it 300 instead' } });
    fireEvent.click(screen.getByRole('button', { name: /^Process$/i }));
    await waitFor(() => {
      expect(screen.getByText('-₹300.00')).toBeInTheDocument();
    });

    // Edit Details prefill verification
    fireEvent.click(screen.getByRole('button', { name: /Edit Details/i }));
    await waitFor(() => {
      expect(screen.getByLabelText('Quantity')).toHaveValue(20);
      expect(screen.getByLabelText(/Price per unit/i)).toHaveValue(2200);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    // Financial query connected to transaction records
    fireEvent.change(input, { target: { value: 'How much money is pending?' } });
    fireEvent.click(screen.getByRole('button', { name: /^Process$/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/pending payment/i).length).toBeGreaterThan(0);
    });

    // Clear conversation resets messages
    fireEvent.click(screen.getByRole('button', { name: /Clear Chat/i }));
    await waitFor(() => {
      expect(screen.getByText(/Speak naturally — for example/i)).toBeInTheDocument();
    });
  });

  it('supports manual entry validation, history filtering, editing, deletion, and navigation', async () => {
    window.history.pushState({}, '', '/language');
    render(<App />);

    fireEvent.click(screen.getAllByText('English')[0]);
    fireEvent.click(screen.getByRole('button', { name: /Try Demo/i }));

    await waitFor(() => {
      expect(screen.getByText('Manual Entry')).toBeInTheDocument();
    });

    // Open Manual Entry and test negative/exceeding validation
    fireEvent.click(screen.getByText('Manual Entry'));
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Price per unit/i), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Part Payment' }));
    fireEvent.change(screen.getByPlaceholderText('15000'), { target: { value: '12000' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Save/i }));

    expect(
      screen.getByText('Amount received cannot exceed the net payable amount.')
    ).toBeInTheDocument();

    // Fix amount received and save
    fireEvent.change(screen.getByPlaceholderText('15000'), { target: { value: '6000' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Save/i }));

    await waitFor(() => {
      expect(
        screen.getAllByText('Your transaction has been saved successfully!').length
      ).toBeGreaterThan(0);
    });

    // Navigate to History, search, delete with confirmation
    fireEvent.click(screen.getAllByText('History')[0]);
    await waitFor(() => {
      expect(screen.getByText('Transaction History')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText(/Search crop, mandi, or ID/i);
    fireEvent.change(searchInput, { target: { value: 'Tomatoes' } });
    expect(screen.getByText(/Tomatoes — 100 Kg/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    expect(screen.getByText('Delete Transaction?')).toBeInTheDocument();
    const deleteButtons = screen.getAllByRole('button', { name: /^Delete$/i });
    fireEvent.click(deleteButtons[deleteButtons.length - 1]);

    await waitFor(() => {
      expect(screen.queryByText(/Tomatoes — 100 Kg/i)).not.toBeInTheDocument();
    });

    // Navigate to Reports & Profile
    fireEvent.click(screen.getAllByText('Reports')[0]);
    await waitFor(() => {
      expect(screen.getByText('Earnings & Reports')).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByText('Profile')[0]);
    await waitFor(() => {
      expect(screen.getByText('Profile & Settings')).toBeInTheDocument();
    });
  });

  it('verifies Phase 4 test transaction (Wheat 20q @ 2200, deductions 700, received 30000) via conversational Assistant across Dashboard, History, and Analytics', async () => {
    window.history.pushState({}, '', '/language');
    render(<App />);

    // Complete onboarding cleanly (not Demo Mode)
    fireEvent.click(screen.getAllByText('English')[0]);
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    fireEvent.change(screen.getByPlaceholderText(/Ramesh Kumar/i), {
      target: { value: 'Suresh Farmer' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Start Using MandiMitra/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Record New Sale').length).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getAllByText('Record New Sale')[0]);

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Or type \/ test what you would speak/i)).toBeInTheDocument();
    });

    const input = screen.getByPlaceholderText(/Or type \/ test what you would speak/i);
    // One-shot multi-slot utterance!
    fireEvent.change(input, {
      target: {
        value:
          'I sold 20 quintals of wheat at 2200 rupees per quintal. Transport cost was 500 and mandi fees were 200.',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Process$/i }));

    await waitFor(() => {
      expect(screen.getAllByText(/Did you receive the full payment/i).length).toBeGreaterThan(0);
    });

    // Partial payment 30000
    fireEvent.change(input, { target: { value: 'I received 30000 rupees, rest is pending' } });
    fireEvent.click(screen.getByRole('button', { name: /^Process$/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Confirm & Save/i })).toBeInTheDocument();
    });
    expect(screen.getByText('₹44,000.00')).toBeInTheDocument();
    expect(screen.getByText('-₹700.00')).toBeInTheDocument();
    expect(screen.getByText('₹43,300.00')).toBeInTheDocument();
    expect(screen.getByText(/₹30,000\.00/)).toBeInTheDocument();
    expect(screen.getByText(/₹13,300\.00/)).toBeInTheDocument();
    expect(screen.getByText('Partially Paid')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm & Save/i }));
    await waitFor(() =>
      expect(
        screen.getAllByText(/Your transaction has been saved successfully/i).length
      ).toBeGreaterThan(0)
    );

    // Return Home -> Dashboard totals
    fireEvent.click(screen.getByRole('button', { name: /^Home$/i }));
    await waitFor(() => expect(screen.getByText('₹44,000.00')).toBeInTheDocument());
    expect(screen.getByText('₹700.00')).toBeInTheDocument();
    expect(screen.getAllByText('₹43,300.00').length).toBeGreaterThan(0);
    expect(screen.getByText('₹13,300.00')).toBeInTheDocument();

    // History page
    fireEvent.click(screen.getAllByText('History')[0]);
    await waitFor(() => expect(screen.getByText('Transaction History')).toBeInTheDocument());
    expect(screen.getByText('₹44,000.00')).toBeInTheDocument();
    expect(screen.getByText('-₹700.00')).toBeInTheDocument();
    expect(screen.getAllByText('₹43,300.00').length).toBeGreaterThan(0);

    // Reports page
    fireEvent.click(screen.getAllByText('Reports')[0]);
    await waitFor(() => expect(screen.getByText('Earnings & Reports')).toBeInTheDocument());
    expect(screen.getByText('₹44,000.00')).toBeInTheDocument();
    expect(screen.getByText('₹43,300.00')).toBeInTheDocument();
    expect(screen.getByText('₹700.00')).toBeInTheDocument();
  });

  it('preserves 5-step guided Hindi mode (/record-guided): Start Assistant -> hear Hindi -> mic crop/qty -> confirm & save -> History & Reports', async () => {
    window.history.pushState({}, '', '/language');
    render(<App />);

    // 1. Select Hindi -> Continue -> Skip onboarding
    fireEvent.click(screen.getByText('हिंदी'));
    fireEvent.click(screen.getByRole('button', { name: /आगे बढ़ें/i }));
    fireEvent.click(screen.getByRole('button', { name: /छोड़ें और शुरू करें/i }));

    await waitFor(() => {
      expect(screen.getAllByText('नई बिक्री दर्ज करें').length).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getAllByText('नई बिक्री दर्ज करें')[0]);

    // Switch from conversational /record to preserved 5-Step Guided Mode (/record-guided)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /5-चरण मोड/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /5-चरण मोड/i }));

    // 2. Click Start Assistant -> hear Step 1 Hindi question
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /सहायक शुरू करें/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /सहायक शुरू करें/i }));
    await waitFor(() => {
      expect(window.speechSynthesis.speak).toHaveBeenCalled();
    });
    const spokenUtterance = window.speechSynthesis.speak.mock.calls[0][0];
    expect(spokenUtterance.lang).toBe('hi-IN');

    // 3. Test missing crop guard: speaking "20 quintal" without crop name must NOT advance!
    fireEvent.change(screen.getByPlaceholderText(/यहाँ लिखकर भी आज़माएं/i), {
      target: { value: '20 quintal' },
    });
    fireEvent.click(screen.getByRole('button', { name: /आगे बढ़ें/i }));
    await waitFor(() => {
      expect(screen.getByText(/आपने कौनसी फसल बेची/i)).toBeInTheDocument();
    });

    // 4. Click microphone and speak Hindi crop & quantity
    fireEvent.click(screen.getByRole('button', { name: /बोलने के लिए माइक दबाएं/i }));
    mockRec.onresult({
      results: [
        Object.assign([{ transcript: 'मैंने 20 क्विंटल गेहूं बेचा' }], { isFinal: true }),
      ],
    });
    fireEvent.click(screen.getAllByRole('button', { name: /रिकॉर्डिंग रोकें/i })[0]);
    await waitFor(() => {
      expect(screen.getByLabelText(/सुना गया वाक्य/i)).toHaveValue('मैंने 20 क्विंटल गेहूं बेचा');
    });
    fireEvent.click(screen.getAllByRole('button', { name: /आगे बढ़ें \(Process\)/i })[0]);

    // 5. Step 2 Price -> Step 3 Deductions -> Step 4 Payment -> Step 5 Confirm
    await waitFor(() => expect(screen.getByText(/2200 rupaye/i)).toBeInTheDocument());
    fireEvent.click(screen.getByText(/2200 rupaye/i));
    await waitFor(() => expect(screen.getByText(/500 rupaye transport/i)).toBeInTheDocument());
    fireEvent.click(screen.getByText(/500 rupaye transport/i));
    await waitFor(() => expect(screen.getByRole('button', { name: /पूरा पैसा मिल गया/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /पूरा पैसा मिल गया/i }));

    await waitFor(() => expect(screen.getByText('बिक्री का पूरा हिसाब')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /पुष्टि करें और सेव करें/i }));
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: /आपका लेन-देन सफलता से सेव हो गया!/i })
      ).toBeInTheDocument()
    );

    // 6. Open History and Reports in Hindi
    fireEvent.click(screen.getAllByText('इतिहास')[0]);
    await waitFor(() => expect(screen.getByText('लेन-देन का इतिहास')).toBeInTheDocument());
    expect(screen.getAllByText('₹43,300.00').length).toBeGreaterThan(0);

    fireEvent.click(screen.getAllByText('रिपोर्ट')[0]);
    await waitFor(() => expect(screen.getByText('कमाई और रिपोर्ट')).toBeInTheDocument());
    expect(screen.getByText('₹43,300.00')).toBeInTheDocument();
  });
});
