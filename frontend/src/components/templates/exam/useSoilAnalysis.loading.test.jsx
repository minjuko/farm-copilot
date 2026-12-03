import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { fetchCapabilities } from "../../../apis/capabilities";
import { getCropNames, getSoilExamData, getSoilFertilizerInfo } from "../../../apis/predict";
import { LoadingProvider, useLoading } from "../../../LoadingContext";
import { useSoilAnalysis } from "./useSoilAnalysis";

jest.mock("../../../apis/capabilities", () => ({
  fetchCapabilities: jest.fn(),
  normalizeCapability: (payload, service) => payload?.[service],
}));
jest.mock("../../../apis/predict", () => ({
  getCropNames: jest.fn(),
  getSoilExamData: jest.fn(),
  getSoilFertilizerInfo: jest.fn(),
  searchSoilAddresses: jest.fn(),
}));

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

const AnalysisProbe = () => {
  const analysis = useSoilAnalysis();
  return (
    <>
      <output data-testid="crop-count">{analysis.cropNames.length}</output>
      <button onClick={() => {
        analysis.selectCrop("감자");
        analysis.changeAddress("주소 A");
      }}>조건 설정</button>
      <button onClick={() => analysis.selectAddress({ display_name: "주소 A" })}>조회</button>
      <button onClick={() => analysis.selectSample(0)}>비료 조회</button>
    </>
  );
};

const Probe = ({ showHook }) => {
  const loading = useLoading();
  const [hasOtherRequest, setHasOtherRequest] = React.useState(false);
  const finishOtherRequest = React.useRef(null);
  return (
    <>
      <output data-testid="global-loading-count">{loading.loadingCount}</output>
      <button onClick={() => {
        finishOtherRequest.current = loading.beginLoading();
        setHasOtherRequest(true);
      }}>Start other request</button>
      {hasOtherRequest && <button onClick={() => {
        finishOtherRequest.current();
        finishOtherRequest.current = null;
        setHasOtherRequest(false);
      }}>Finish other request</button>}
      {showHook && <AnalysisProbe />}
    </>
  );
};

beforeEach(() => {
  jest.clearAllMocks();
  fetchCapabilities.mockResolvedValue({ data: { soil: { available: true } } });
  getCropNames.mockResolvedValue({ data: { crop_names: ["감자"] } });
  getSoilExamData.mockResolvedValue({ data: { soil_data: [{ PNU_Nm: "필지", ACID: "6.5" }] } });
});

const mountAndStartSoilRequest = async () => {
  const view = render(<LoadingProvider><Probe showHook /></LoadingProvider>);
  await waitFor(() => expect(screen.getByTestId("crop-count")).toHaveTextContent("1"));
  act(() => screen.getByRole("button", { name: "조건 설정" }).click());
  act(() => screen.getByRole("button", { name: "조회" }).click());
  await waitFor(() => expect(screen.getByTestId("global-loading-count")).toHaveTextContent("1"));
  return view;
};

const unmountAnalysisOnly = (rerender) => {
  rerender(<LoadingProvider><Probe showHook={false} /></LoadingProvider>);
};

test("releases provider loading after the soil screen unmounts and its request settles", async () => {
  const request = deferred();
  getSoilExamData.mockReturnValue(request.promise);
  const { rerender } = await mountAndStartSoilRequest();
  unmountAnalysisOnly(rerender);
  await act(async () => {
    request.resolve({ data: { soil_data: [{ PNU_Nm: "필지" }] } });
    await request.promise;
  });

  expect(screen.getByTestId("global-loading-count")).toHaveTextContent("0");
});

test("releases provider loading after a delayed soil failure and screen unmount", async () => {
  const request = deferred();
  getSoilExamData.mockReturnValue(request.promise);
  const { rerender } = await mountAndStartSoilRequest();
  unmountAnalysisOnly(rerender);

  await act(async () => {
    request.reject(new Error("soil lookup failed"));
    await request.promise.catch(() => undefined);
  });

  expect(screen.getByTestId("global-loading-count")).toHaveTextContent("0");
});

const mountAndStartFertilizerRequest = async (request) => {
  getSoilExamData.mockResolvedValue({ data: { soil_data: [{ PNU_Nm: "필지", ACID: "6.5" }] } });
  getSoilFertilizerInfo.mockReturnValue(request.promise);
  const view = render(<LoadingProvider><Probe showHook /></LoadingProvider>);
  await waitFor(() => expect(screen.getByTestId("crop-count")).toHaveTextContent("1"));
  act(() => screen.getByRole("button", { name: "조건 설정" }).click());
  act(() => screen.getByRole("button", { name: "조회" }).click());
  await waitFor(() => expect(screen.getByTestId("global-loading-count")).toHaveTextContent("0"));
  act(() => screen.getByRole("button", { name: "비료 조회" }).click());
  await waitFor(() => expect(screen.getByTestId("global-loading-count")).toHaveTextContent("1"));
  return view;
};

test.each([
  ["success", (request) => request.resolve({ data: { data: [{ N: 1 }] } })],
  ["failure", (request) => request.reject(new Error("fertilizer lookup failed"))],
])("releases provider loading after a delayed fertilizer %s and screen unmount", async (_outcome, settle) => {
  const request = deferred();
  const { rerender } = await mountAndStartFertilizerRequest(request);
  unmountAnalysisOnly(rerender);

  await act(async () => {
    settle(request);
    await request.promise.catch(() => undefined);
  });

  expect(screen.getByTestId("global-loading-count")).toHaveTextContent("0");
});

test("finishing the soil request leaves a concurrent provider request active", async () => {
  const request = deferred();
  getSoilExamData.mockReturnValue(request.promise);
  const { rerender } = await mountAndStartSoilRequest();
  act(() => screen.getByRole("button", { name: "Start other request" }).click());
  expect(screen.getByTestId("global-loading-count")).toHaveTextContent("2");
  unmountAnalysisOnly(rerender);

  await act(async () => {
    request.resolve({ data: { soil_data: [] } });
    await request.promise;
  });

  expect(screen.getByTestId("global-loading-count")).toHaveTextContent("1");
  act(() => screen.getByRole("button", { name: "Finish other request" }).click());
  expect(screen.getByTestId("global-loading-count")).toHaveTextContent("0");
});
