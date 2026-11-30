import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../src/App';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { createTransactionRecord } from '../src/utils/storage';

describe('Crash Resistance, Failure Recovery & Performance Pagination', () => {
  it('renders ErrorBoundary fallback screen when a child throws unexpectedly', () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {});
    function BrokenWidget() {
      throw new Error('Unexpected UI failure');
    }

    render(
      <ErrorBoundary>
        <BrokenWidget />
      </ErrorBoundary>
    );

    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reload Dashboard/i })).toBeInTheDocument();
    consoleErr.mockRestore();
  });

  it('surfaces backend 503 database outage explicitly without faking saved status and supports Dashboard retry', async () => {
    globalThis.fetch = vi.fn((url, options) => {
      if (String(url).startsWith('/api/transactions') && options?.method === 'POST') {
        return Promise.resolve({
          ok: false,
          status: 503,
          json: () => Promise.resolve({ message: 'Database unavailable right now.' }),
        });
      }
      if (String(url).startsWith('/api/transactions')) {
        return Promise.resolve({
          ok: false,
          status: 503,
          json: () => Promise.resolve({ message: 'Unable to reach MongoDB.' }),
        });
      }
      return Promise.resolve({
        ok: false,
        status: 503,
        json: () => Promise.resolve({ status: 'degraded' }),
      });
    });

    await expect(
      createTransactionRecord({ cropName: 'Wheat', quantity: 10, pricePerUnit: 2000 })
    ).rejects.toThrow('Database unavailable right now.');

    localStorage.setItem('mandimitra_lang', 'en');
    localStorage.setItem('mandimitra_onboarded', 'true');
    localStorage.setItem('mandimitra_profile', JSON.stringify({ farmerId: 'f1', name: 'Test' }));
    window.history.pushState({}, '', '/dashboard');

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Unable to reach MongoDB.');
    });

    // Recover when backend returns 200 OK on Retry
    globalThis.fetch = vi.fn((url) => {
      if (String(url).startsWith('/api/transactions')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ transactions: [] }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ status: 'ok', database: 'mongodb' }),
      });
    });

    fireEvent.click(screen.getByRole('button', { name: /Try again|Retry/i }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('paginates large transaction lists in HistoryPage and blocks duplicate Manual Entry submits', async () => {
    const manyTxs = Array.from({ length: 25 }, (_, i) => ({
      id: `TX-${i + 1}`,
      _id: `TX-${i + 1}`,
      cropName: 'Wheat',
      quantity: 10 + i,
      unit: 'Quintal',
      pricePerUnit: 2200,
      grossAmount: (10 + i) * 2200,
      totalDeductions: 0,
      netAmount: (10 + i) * 2200,
      amountReceived: (10 + i) * 2200,
      outstandingAmount: 0,
      paymentStatus: 'Fully Paid',
      mandiName: 'Azadpur Mandi',
      transactionDate: new Date(Date.now() - i * 3600 * 1000).toISOString(),
    }));

    let resolvePost;
    let postCount = 0;
    globalThis.fetch = vi.fn((url, options) => {
      if (String(url).startsWith('/api/transactions') && options?.method === 'POST') {
        postCount += 1;
        return new Promise((resolve) => {
          resolvePost = () =>
            resolve({
              ok: true,
              status: 201,
              json: () =>
                Promise.resolve({
                  transaction: { ...manyTxs[0], id: 'TX-NEW', _id: 'TX-NEW' },
                }),
            });
        });
      }
      if (String(url).startsWith('/api/transactions')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ transactions: manyTxs }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ status: 'ok', database: 'mongodb' }),
      });
    });

    localStorage.setItem('mandimitra_lang', 'en');
    localStorage.setItem('mandimitra_onboarded', 'true');
    localStorage.setItem('mandimitra_profile', JSON.stringify({ farmerId: 'f1', name: 'Test' }));
    window.history.pushState({}, '', '/history');

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('TX-1')).toBeInTheDocument();
    });
    expect(screen.queryByText('TX-25')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Show More \(5\)/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Show More \(5\)/i }));
    expect(screen.getByText('TX-25')).toBeInTheDocument();

    // Open Manual Entry modal and verify rapid double-submit only sends 1 POST request
    fireEvent.click(screen.getByRole('button', { name: /Manual Entry/i }));
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Price per unit/i), { target: { value: '2200' } });

    const submitBtn = screen.getByRole('button', { name: /Confirm & Save/i });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(postCount).toBe(1);
    expect(submitBtn).toBeDisabled();
    resolvePost();

    await waitFor(() => {
      expect(screen.queryByLabelText('Quantity')).not.toBeInTheDocument();
    });
  });
});
