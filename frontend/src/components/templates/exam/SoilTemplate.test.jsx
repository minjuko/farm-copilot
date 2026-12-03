import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { fetchCapabilities } from "../../../apis/capabilities";
import {
  getCropNames,
  getSoilExamData,
  getSoilFertilizerInfo,
  searchSoilAddresses,
} from "../../../apis/predict";
import SoilTemplate from "./SoilTemplate";

const mockFinishLoading = jest.fn();
const mockBeginLoading = jest.fn(() => mockFinishLoading);

jest.mock("../../../apis/capabilities", () => ({
  fetchCapabilities: jest.fn(),
  normalizeCapability: (payload, service) => payload[service],
}));
jest.mock("../../../apis/predict", () => ({
  getCropNames: jest.fn(),
  getSoilExamData: jest.fn(),
  getSoilFertilizerInfo: jest.fn(),
  searchSoilAddresses: jest.fn(),
}));
jest.mock("../../../LoadingContext", () => ({
  useLoading: () => ({ beginLoading: mockBeginLoading }),
}));
jest.mock("../../atoms/CustomModal", () => ({ isOpen, content, onRequestClose }) => (
  isOpen ? <div role="alert">{content}<button onClick={onRequestClose}>닫기</button></div> : null
));
jest.mock("./SoilResults", () => ({ cropName, fertilizerData }) => (
  <div data-testid="soil-results">{cropName}:{fertilizerData?.[0]?.pre_Fert_N}</div>
));

const soilSample = {
  No: "1",
  PNU_Nm: "selected parcel 1-2",
  Exam_Day: "20260831",
  ACID: "6.5",
};

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

const beginFertilizerRequest = async (request) => {
  getSoilFertilizerInfo.mockImplementationOnce(() => request.promise);
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SoilTemplate />
    </MemoryRouter>
  );

  fireEvent.click(screen.getByLabelText("작물 이름"));
  fireEvent.click(await screen.findByRole("option", { name: "pepper" }));
  fireEvent.change(screen.getByLabelText("주소"), { target: { value: "old address" } });
  const searchButton = screen.getByRole("button", { name: /주소 검색/ });
  await waitFor(() => expect(searchButton).toBeEnabled());
  fireEvent.click(searchButton);
  fireEvent.click(await screen.findByRole("button", { name: "selected parcel 1-2" }));

  const sampleSelect = screen.getByLabelText("상세 주소 선택");
  await waitFor(() => expect(sampleSelect).toBeEnabled());
  fireEvent.change(sampleSelect, { target: { value: "0" } });
  await waitFor(() => expect(getSoilFertilizerInfo).toHaveBeenCalledTimes(1));
  expect(screen.getByLabelText("작물 이름")).toBeEnabled();
  expect(screen.getByLabelText("주소")).toBeEnabled();
};

beforeEach(() => {
  jest.clearAllMocks();
  mockBeginLoading.mockReturnValue(mockFinishLoading);
  fetchCapabilities.mockResolvedValue({ data: { soil: { status: "live", available: true } } });
  getCropNames.mockResolvedValue({ data: { crop_names: ["pepper", "tomato"] } });
  searchSoilAddresses.mockResolvedValue({
    data: {
      normalized_query: "normalized address",
      results: [{ address_name: "parcel 1-2", display_name: "selected parcel 1-2" }],
    },
  });
  getSoilExamData.mockResolvedValue({ data: { soil_data: [soilSample] } });
  getSoilFertilizerInfo.mockResolvedValue({ data: { data: [{ pre_Fert_N: "10" }] } });
});

test("shows a toast when address search is requested without an address", async () => {
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SoilTemplate />
    </MemoryRouter>
  );

  const searchButton = screen.getByRole("button", { name: /주소 검색/ });
  await waitFor(() => expect(searchButton).toBeEnabled());
  fireEvent.click(searchButton);

  expect(screen.getByText("주소를 입력해주세요.")).toBeInTheDocument();
  expect(searchSoilAddresses).not.toHaveBeenCalled();
});

test("connects crop, address, soil sample, and fertilizer steps through the analysis hook", async () => {
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SoilTemplate />
    </MemoryRouter>
  );

  await waitFor(() => expect(getCropNames).toHaveBeenCalled());
  fireEvent.click(screen.getByLabelText("작물 이름"));
  fireEvent.click(await screen.findByRole("option", { name: "pepper" }));
  fireEvent.change(screen.getByLabelText("주소"), { target: { value: "old address" } });

  const searchButton = screen.getByRole("button", { name: /주소 검색/ });
  await waitFor(() => expect(searchButton).toBeEnabled());
  fireEvent.click(searchButton);
  fireEvent.click(await screen.findByRole("button", { name: "selected parcel 1-2" }));

  expect(getSoilExamData).toHaveBeenCalledWith("pepper", "selected parcel 1-2");
  const sampleSelect = screen.getByLabelText("상세 주소 선택");
  await waitFor(() => expect(sampleSelect).toBeEnabled());
  fireEvent.change(sampleSelect, { target: { value: "0" } });

  await waitFor(() => expect(screen.getByTestId("soil-results")).toHaveTextContent("pepper:10"));
  expect(getSoilFertilizerInfo).toHaveBeenCalledWith(expect.objectContaining({
    crop_code: "pepper",
    PNU_Nm: "selected parcel 1-2",
  }));
});

test("does not show a late fertilizer recommendation after the address changes", async () => {
  const request = deferred();
  await beginFertilizerRequest(request);

  fireEvent.change(screen.getByLabelText("주소"), { target: { value: "new address" } });
  await act(async () => {
    request.resolve({ data: { data: [{ pre_Fert_N: "stale" }] } });
    await request.promise;
  });

  expect(screen.queryByTestId("soil-results")).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("does not show a late fertilizer failure after the crop changes", async () => {
  const request = deferred();
  await beginFertilizerRequest(request);

  fireEvent.change(screen.getByLabelText("작물 이름"), { target: { value: "tomato" } });
  await act(async () => {
    request.reject({ response: { status: 503 } });
    await request.promise.catch(() => undefined);
  });

  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.queryByTestId("soil-results")).not.toBeInTheDocument();
  expect(mockBeginLoading).toHaveBeenCalled();
  expect(mockFinishLoading).toHaveBeenCalled();

  const searchButton = screen.getByRole("button", { name: /주소 검색/ });
  fireEvent.click(searchButton);
  fireEvent.click(await screen.findByRole("button", { name: "selected parcel 1-2" }));
  const sampleSelect = screen.getByLabelText("상세 주소 선택");
  await waitFor(() => expect(sampleSelect).toBeEnabled());
  fireEvent.change(sampleSelect, { target: { value: "0" } });

  await waitFor(() => expect(screen.getByTestId("soil-results")).toHaveTextContent("tomato:10"));
});

test("shows an error for a failure on the current fertilizer request", async () => {
  const request = deferred();
  await beginFertilizerRequest(request);

  await act(async () => {
    request.reject({ response: { status: 503 } });
    await request.promise.catch(() => undefined);
  });

  expect(screen.getByRole("alert")).toBeInTheDocument();
  expect(mockBeginLoading).toHaveBeenCalled();
  expect(mockFinishLoading).toHaveBeenCalled();
});

test("shows a genuine empty soil result and allows another search", async () => {
  getSoilExamData.mockResolvedValueOnce({ data: { soil_data: [] } })
    .mockResolvedValueOnce({ data: { soil_data: [soilSample] } });
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SoilTemplate />
    </MemoryRouter>
  );

  fireEvent.click(screen.getByLabelText("작물 이름"));
  fireEvent.click(await screen.findByRole("option", { name: "pepper" }));
  fireEvent.change(screen.getByLabelText("주소"), { target: { value: "sample address" } });
  const searchButton = screen.getByRole("button", { name: /주소 검색/ });
  await waitFor(() => expect(searchButton).toBeEnabled());
  fireEvent.click(searchButton);

  expect(await screen.findByRole("alert")).toHaveTextContent("현재 주소에 해당하는 데이터가 없습니다.");
  expect(screen.getByLabelText("상세 주소 선택")).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  fireEvent.click(searchButton);

  await waitFor(() => expect(getSoilExamData).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.getByLabelText("상세 주소 선택")).toBeEnabled());
});

test("discards a soil lookup response after the selected crop changes", async () => {
  let resolveSoilLookup;
  getSoilExamData.mockImplementationOnce(() => new Promise((resolve) => {
    resolveSoilLookup = resolve;
  }));
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SoilTemplate />
    </MemoryRouter>
  );

  fireEvent.click(screen.getByLabelText("작물 이름"));
  fireEvent.click(await screen.findByRole("option", { name: "pepper" }));
  fireEvent.change(screen.getByLabelText("주소"), { target: { value: "sample address" } });
  const searchButton = screen.getByRole("button", { name: /주소 검색/ });
  await waitFor(() => expect(searchButton).toBeEnabled());
  fireEvent.click(searchButton);
  await waitFor(() => expect(getSoilExamData).toHaveBeenCalledWith("pepper", "selected parcel 1-2"));

  fireEvent.click(screen.getByLabelText("작물 이름"));
  fireEvent.click(await screen.findByRole("option", { name: "tomato" }));
  resolveSoilLookup({ data: { soil_data: [soilSample] } });

  await waitFor(() => expect(screen.getByLabelText("상세 주소 선택")).toBeDisabled());
  expect(getSoilFertilizerInfo).not.toHaveBeenCalled();
});

test("discards a stale soil lookup failure after the selected crop changes", async () => {
  let rejectSoilLookup;
  getSoilExamData.mockImplementationOnce(() => new Promise((_resolve, reject) => {
    rejectSoilLookup = reject;
  }));
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SoilTemplate />
    </MemoryRouter>
  );

  fireEvent.click(screen.getByLabelText("작물 이름"));
  fireEvent.click(await screen.findByRole("option", { name: "pepper" }));
  fireEvent.change(screen.getByLabelText("주소"), { target: { value: "sample address" } });
  const searchButton = screen.getByRole("button", { name: /주소 검색/ });
  await waitFor(() => expect(searchButton).toBeEnabled());
  fireEvent.click(searchButton);
  await waitFor(() => expect(getSoilExamData).toHaveBeenCalledWith("pepper", "selected parcel 1-2"));

  fireEvent.click(screen.getByLabelText("작물 이름"));
  fireEvent.click(await screen.findByRole("option", { name: "tomato" }));
  await act(async () => {
    rejectSoilLookup({ response: { status: 503 } });
  });

  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByLabelText("상세 주소 선택")).toBeDisabled();
});

test("finishes provider loading when a soil lookup resolves after unmount", async () => {
  let resolveSoilLookup;
  getSoilExamData.mockImplementationOnce(() => new Promise((resolve) => {
    resolveSoilLookup = resolve;
  }));
  const { unmount } = render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SoilTemplate />
    </MemoryRouter>
  );

  fireEvent.click(screen.getByLabelText("작물 이름"));
  fireEvent.click(await screen.findByRole("option", { name: "pepper" }));
  fireEvent.change(screen.getByLabelText("주소"), { target: { value: "sample address" } });
  const searchButton = screen.getByRole("button", { name: /주소 검색/ });
  await waitFor(() => expect(searchButton).toBeEnabled());
  fireEvent.click(searchButton);
  await waitFor(() => expect(getSoilExamData).toHaveBeenCalledWith("pepper", "selected parcel 1-2"));
  unmount();
  await act(async () => {
    resolveSoilLookup({ data: { soil_data: [soilSample] } });
  });

  expect(mockBeginLoading).toHaveBeenCalled();
  expect(mockFinishLoading).toHaveBeenCalled();
});

test("shows an external soil lookup error without a sample", async () => {
  getSoilExamData.mockRejectedValue({ response: { status: 503 } });
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SoilTemplate />
    </MemoryRouter>
  );

  fireEvent.click(screen.getByLabelText("작물 이름"));
  fireEvent.click(await screen.findByRole("option", { name: "pepper" }));
  fireEvent.change(screen.getByLabelText("주소"), { target: { value: "sample address" } });
  const searchButton = screen.getByRole("button", { name: /주소 검색/ });
  await waitFor(() => expect(searchButton).toBeEnabled());
  fireEvent.click(searchButton);

  expect(await screen.findByRole("alert")).toHaveTextContent(/서비스|조회|다시/);
  expect(screen.getByLabelText("상세 주소 선택")).toBeDisabled();
});
