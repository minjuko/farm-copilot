import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { LoadingProvider } from '../../../LoadingContext';
import { getSessionDetails } from '../../../apis/crop';
import useSessionDetails from './useSessionDetails';

jest.mock('../../../apis/crop', () => ({ getSessionDetails: jest.fn() }));

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

const Probe = () => {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { sessionDetails, errorMessage, isFetching, isLoading } = useSessionDetails(sessionId);
  return (
    <main>
      <p data-testid="requested">{sessionId}</p>
      <p data-testid="loading">{String(isLoading)}</p>
      <p data-testid="fetching">{String(isFetching)}</p>
      <p data-testid="result">{sessionDetails?.results[0]?.crop_name ?? ''}</p>
      <p data-testid="error">{errorMessage}</p>
      <button onClick={() => navigate('/sessions/new')}>새 세션으로 이동</button>
    </main>
  );
};

const response = (cropName) => ({ data: { results: [{ crop_name: cropName }] } });

describe('useSessionDetails request lifecycle', () => {
  beforeEach(() => getSessionDetails.mockReset());

  it('ignores an older result after the route changes and balances both loading requests', async () => {
    const oldRequest = deferred();
    const newRequest = deferred();
    getSessionDetails.mockImplementation((id) => id === 'old' ? oldRequest.promise : newRequest.promise);
    render(
      <LoadingProvider>
        <MemoryRouter initialEntries={['/sessions/old']}>
          <Routes><Route path="/sessions/:sessionId" element={<Probe />} /></Routes>
        </MemoryRouter>
      </LoadingProvider>,
    );

    await waitFor(() => expect(getSessionDetails).toHaveBeenCalledWith('old'));
    fireEvent.click(screen.getByRole('button', { name: '새 세션으로 이동' }));
    await waitFor(() => expect(getSessionDetails).toHaveBeenCalledWith('new'));
    expect(screen.getByTestId('loading')).toHaveTextContent('true');

    await act(async () => { newRequest.resolve(response('New')); await newRequest.promise; });
    expect(screen.getByTestId('result')).toHaveTextContent('New');
    expect(screen.getByTestId('loading')).toHaveTextContent('true');

    await act(async () => { oldRequest.resolve(response('Old')); await oldRequest.promise; });
    expect(screen.getByTestId('result')).toHaveTextContent('New');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(screen.getByTestId('fetching')).toHaveTextContent('false');
  });
});
