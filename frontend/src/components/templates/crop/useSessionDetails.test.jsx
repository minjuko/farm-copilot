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
      <button onClick={() => navigate('/sessions/latest')}>Latest</button>
      <button onClick={() => navigate('/exit')}>Exit</button>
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

  it('ignores a stale unauthorized error after the latest route succeeds', async () => {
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
    fireEvent.click(screen.getAllByRole('button')[0]);
    await waitFor(() => expect(getSessionDetails).toHaveBeenCalledWith('new'));
    await act(async () => { newRequest.resolve(response('New')); await newRequest.promise; });
    const unauthorized = Object.assign(new Error('expired'), { response: { status: 401 } });
    await act(async () => { oldRequest.reject(unauthorized); await oldRequest.promise.catch(() => {}); });

    expect(screen.getByTestId('requested')).toHaveTextContent('new');
    expect(screen.getByTestId('result')).toHaveTextContent('New');
    expect(screen.getByTestId('error')).toBeEmptyDOMElement();
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('keeps only the latest response during rapid route changes', async () => {
    const requests = { first: deferred(), new: deferred(), latest: deferred() };
    getSessionDetails.mockImplementation((id) => requests[id].promise);
    render(
      <LoadingProvider>
        <MemoryRouter initialEntries={['/sessions/first']}>
          <Routes><Route path="/sessions/:sessionId" element={<Probe />} /></Routes>
        </MemoryRouter>
      </LoadingProvider>,
    );

    await waitFor(() => expect(getSessionDetails).toHaveBeenCalledWith('first'));
    fireEvent.click(screen.getAllByRole('button')[0]);
    await waitFor(() => expect(getSessionDetails).toHaveBeenCalledWith('new'));
    fireEvent.click(screen.getByRole('button', { name: 'Latest' }));
    await waitFor(() => expect(getSessionDetails).toHaveBeenCalledWith('latest'));

    await act(async () => { requests.new.resolve(response('Stale second')); await requests.new.promise; });
    await act(async () => { requests.first.resolve(response('Stale first')); await requests.first.promise; });
    expect(screen.getByTestId('result')).toBeEmptyDOMElement();
    expect(screen.getByTestId('loading')).toHaveTextContent('true');

    await act(async () => { requests.latest.resolve(response('Latest')); await requests.latest.promise; });
    expect(screen.getByTestId('requested')).toHaveTextContent('latest');
    expect(screen.getByTestId('result')).toHaveTextContent('Latest');
    expect(screen.getByTestId('fetching')).toHaveTextContent('false');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('shows the latest request failure and waits for stale requests before clearing loading', async () => {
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
    fireEvent.click(screen.getAllByRole('button')[0]);
    await waitFor(() => expect(getSessionDetails).toHaveBeenCalledWith('new'));
    const failure = Object.assign(new Error('server unavailable'), { response: { status: 503 } });
    await act(async () => { newRequest.reject(failure); await newRequest.promise.catch(() => {}); });
    expect(screen.getByTestId('error')).not.toBeEmptyDOMElement();
    expect(screen.getByTestId('fetching')).toHaveTextContent('false');
    expect(screen.getByTestId('loading')).toHaveTextContent('true');

    await act(async () => { oldRequest.resolve(response('Old')); await oldRequest.promise; });
    expect(screen.getByTestId('result')).toBeEmptyDOMElement();
    expect(screen.getByTestId('error')).not.toBeEmptyDOMElement();
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('does not navigate from an unauthorized response after the detail route unmounts', async () => {
    const request = deferred();
    getSessionDetails.mockReturnValue(request.promise);
    render(
      <LoadingProvider>
        <MemoryRouter initialEntries={['/sessions/old']}>
          <Routes>
            <Route path="/sessions/:sessionId" element={<Probe />} />
            <Route path="/exit" element={<p>Exited</p>} />
            <Route path="/login" element={<p>Login</p>} />
          </Routes>
        </MemoryRouter>
      </LoadingProvider>,
    );

    await waitFor(() => expect(getSessionDetails).toHaveBeenCalledWith('old'));
    fireEvent.click(screen.getByRole('button', { name: 'Exit' }));
    expect(screen.getByText('Exited')).toBeInTheDocument();
    const unauthorized = Object.assign(new Error('expired'), { response: { status: 401 } });
    await act(async () => { request.reject(unauthorized); await request.promise.catch(() => {}); });

    expect(screen.getByText('Exited')).toBeInTheDocument();
    expect(screen.queryByText('Login')).not.toBeInTheDocument();
  });
});
