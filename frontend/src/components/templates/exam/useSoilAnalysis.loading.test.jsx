import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { fetchCapabilities } from "../../../apis/capabilities";
import { getCropNames, getSoilExamData } from "../../../apis/predict";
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
  const promise = new Promise((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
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
    </>
  );
};

const Probe = ({ showHook }) => {
  const loading = useLoading();
  return (
    <>
      <output data-testid="global-loading-count">{loading.loadingCount}</output>
      {showHook && <AnalysisProbe />}
    </>
  );
};

beforeEach(() => {
  jest.clearAllMocks();
  fetchCapabilities.mockResolvedValue({ data: { soil: { available: true } } });
  getCropNames.mockResolvedValue({ data: { crop_names: ["감자"] } });
});

test("releases provider loading after the soil screen unmounts and its request settles", async () => {
  const request = deferred();
  getSoilExamData.mockReturnValue(request.promise);
  const { rerender } = render(
    <LoadingProvider>
      <Probe showHook />
    </LoadingProvider>
  );
  await waitFor(() => expect(screen.getByTestId("crop-count")).toHaveTextContent("1"));
  await screen.findByRole("button", { name: "조회" });

  act(() => screen.getByRole("button", { name: "조건 설정" }).click());
  act(() => screen.getByRole("button", { name: "조회" }).click());
  await waitFor(() => expect(screen.getByTestId("global-loading-count")).toHaveTextContent("1"));
  rerender(<LoadingProvider><Probe showHook={false} /></LoadingProvider>);
  await act(async () => {
    request.resolve({ data: { soil_data: [{ PNU_Nm: "필지" }] } });
    await request.promise;
  });

  expect(screen.getByTestId("global-loading-count")).toHaveTextContent("0");
});
