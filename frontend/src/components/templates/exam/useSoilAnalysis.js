import { useEffect, useRef, useState } from "react";
import { fetchCapabilities, normalizeCapability } from "../../../apis/capabilities";
import { getApiErrorMessage, getServiceErrorMessage } from "../../../apis/error";
import {
  getCropNames,
  getSoilExamData,
  getSoilFertilizerInfo,
  searchSoilAddresses,
} from "../../../apis/predict";
import { useLoading } from "../../../LoadingContext";
import { buildFertilizerPayload, isFertilizerNotFound } from "./soilFlow";

const resetResultState = (setters) => {
  setters.setSoilData([]);
  setters.setSelectedSample(null);
  setters.setFertilizerData(null);
  setters.setIsFertilizerUnavailable(false);
};

export const useSoilAnalysis = () => {
  const { beginLoading, setIsLoading } = useLoading();
  const [cropName, setCropName] = useState("");
  const [cropNames, setCropNames] = useState([]);
  const [address, setAddress] = useState("");
  const [backendAddress, setBackendAddress] = useState("");
  const [addressResults, setAddressResults] = useState([]);
  const [soilData, setSoilData] = useState([]);
  const [selectedSample, setSelectedSample] = useState(null);
  const [fertilizerData, setFertilizerData] = useState(null);
  const [isFertilizerUnavailable, setIsFertilizerUnavailable] = useState(false);
  const [error, setError] = useState(null);
  const [isErrorModalOpen, setIsErrorModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [isSoilLoading, setIsSoilLoading] = useState(false);
  const [isFertilizerLoading, setIsFertilizerLoading] = useState(false);
  const [isAddressSearching, setIsAddressSearching] = useState(false);
  const [serviceCapability, setServiceCapability] = useState({
    status: "checking",
    available: false,
  });
  const soilRequestInFlight = useRef(false);
  const fertilizerRequestInFlight = useRef(false);
  const soilLookupVersion = useRef(0);
  const fertilizerLookupVersion = useRef(0);
  const isMounted = useRef(true);
  const toastTimer = useRef(null);

  const resultSetters = {
    setSoilData,
    setSelectedSample,
    setFertilizerData,
    setIsFertilizerUnavailable,
  };

  const showError = (message) => {
    setError(message);
    setIsErrorModalOpen(true);
  };

  const showToast = (message) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastMessage(message);
    toastTimer.current = setTimeout(() => setToastMessage(""), 2500);
  };

  const startGlobalLoading = () => {
    if (beginLoading) return beginLoading();
    setIsLoading(true);
    let isFinished = false;
    return () => {
      if (isFinished) return;
      isFinished = true;
      setIsLoading(false);
    };
  };

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      soilLookupVersion.current += 1;
    };
  }, []);

  useEffect(() => {
    let isActive = true;
    fetchCapabilities()
      .then((response) => {
        if (isActive) setServiceCapability(normalizeCapability(response?.data, "soil"));
      })
      .catch(() => {
        if (isActive) setServiceCapability({ status: "limited", available: false });
      });
    return () => { isActive = false; };
  }, []);

  useEffect(() => {
    let isActive = true;
    getCropNames()
      .then((response) => {
        if (isActive) setCropNames(Array.isArray(response?.data?.crop_names) ? response.data.crop_names : []);
      })
      .catch(() => {
        if (isActive) showError("작물 이름을 불러오는 중 오류가 발생했습니다.");
      });
    return () => { isActive = false; };
  }, []);

  const changeCropName = (value) => {
    soilLookupVersion.current += 1;
    fertilizerLookupVersion.current += 1;
    setCropName(value);
    resetResultState(resultSetters);
  };

  const selectCrop = (value) => {
    soilLookupVersion.current += 1;
    fertilizerLookupVersion.current += 1;
    setCropName(value);
    resetResultState(resultSetters);
  };

  const changeAddress = (value) => {
    soilLookupVersion.current += 1;
    fertilizerLookupVersion.current += 1;
    setAddress(value);
    setBackendAddress("");
    setAddressResults([]);
    resetResultState(resultSetters);
  };

  const searchAddress = async () => {
    if (!serviceCapability.available || isAddressSearching) return;
    if (!address.trim()) {
      showToast("주소를 입력해주세요.");
      return;
    }
    const lookupVersion = soilLookupVersion.current;
    try {
      setIsAddressSearching(true);
      const response = await searchSoilAddresses(address.trim());
      if (lookupVersion !== soilLookupVersion.current) return;
      const addressResults = response?.data?.results;
      if (!Array.isArray(addressResults) || addressResults.length === 0) {
        setAddressResults([]);
        showError("검색된 주소가 없습니다.");
        return;
      }
      setAddressResults(addressResults);
      setError(null);
      const firstResult = addressResults[0];
      const resolvedAddress = firstResult.display_name || firstResult.address_name;
      setBackendAddress(resolvedAddress);
      if (cropNames.includes(cropName)) {
        await fetchSoilExamData(resolvedAddress);
      }
    } catch (requestError) {
      if (lookupVersion !== soilLookupVersion.current) return;
      setAddressResults([]);
      showError(getApiErrorMessage(
        requestError,
        "주소 검색 서비스를 사용할 수 없습니다. 잠시 후 다시 시도해주세요."
      ));
    } finally {
      if (isMounted.current) setIsAddressSearching(false);
    }
  };

  const fetchSoilExamData = async (selectedAddress = address) => {
    if (!serviceCapability.available) {
      showError("토양 분석 외부 API가 설정되지 않아 현재 실시간 조회를 지원하지 않습니다.");
      return;
    }
    if (soilRequestInFlight.current) return;
    if (!cropNames.includes(cropName) || !selectedAddress.trim()) {
      showError("작물 이름과 주소를 정확히 입력해 주세요.");
      return;
    }

    const lookupVersion = soilLookupVersion.current;
    let finishGlobalLoading;
    try {
      soilRequestInFlight.current = true;
      setIsSoilLoading(true);
      finishGlobalLoading = startGlobalLoading();
      resetResultState(resultSetters);
      const response = await getSoilExamData(cropName, selectedAddress.trim());
      if (lookupVersion !== soilLookupVersion.current) return;
      const soilItems = response?.data?.soil_data;
      if (!Array.isArray(soilItems) || soilItems.length === 0) {
        showError("현재 주소에 해당하는 데이터가 없습니다.");
        return;
      }
      setSoilData(soilItems);
      setBackendAddress(selectedAddress.trim());
      setError(null);
    } catch (requestError) {
      if (lookupVersion !== soilLookupVersion.current) return;
      setSoilData([]);
      showError(getApiErrorMessage(
        requestError,
        "토양 분석 서비스를 사용할 수 없습니다. 잠시 후 다시 시도해주세요."
      ));
    } finally {
      soilRequestInFlight.current = false;
      finishGlobalLoading?.();
      if (isMounted.current) setIsSoilLoading(false);
    }
  };

  const selectAddress = (addressResult) => {
    const selectedAddress = addressResult.display_name || addressResult.address_name;
    setBackendAddress(selectedAddress);
    setAddressResults([]);
    fetchSoilExamData(selectedAddress);
  };

  const selectSample = async (sampleIndex) => {
    if (!serviceCapability.available || fertilizerRequestInFlight.current) return;
    const selectedSoilSample = soilData[Number(sampleIndex)];
    if (!selectedSoilSample) return;
    setSelectedSample(selectedSoilSample);
    setFertilizerData(null);
    setIsFertilizerUnavailable(false);

    const { payload, error: payloadError } = buildFertilizerPayload({
      cropName,
      address: backendAddress || address.trim(),
      soilItem: selectedSoilSample,
    });
    if (payloadError) {
      showError(payloadError);
      return;
    }

    const lookupVersion = fertilizerLookupVersion.current;
    let finishGlobalLoading;
    try {
      fertilizerRequestInFlight.current = true;
      setIsFertilizerLoading(true);
      finishGlobalLoading = startGlobalLoading();
      const response = await getSoilFertilizerInfo(payload);
      if (!isMounted.current || lookupVersion !== fertilizerLookupVersion.current) return;
      const fertilizerItems = response?.data?.data;
      if (!Array.isArray(fertilizerItems) || fertilizerItems.length === 0) {
        setIsFertilizerUnavailable(true);
        return;
      }
      setFertilizerData(fertilizerItems);
      setError(null);
    } catch (requestError) {
      if (!isMounted.current || lookupVersion !== fertilizerLookupVersion.current) return;
      if (isFertilizerNotFound(requestError)) {
        setIsFertilizerUnavailable(true);
      } else {
        showError(getServiceErrorMessage(
          requestError,
          "비료 추천 서비스를 사용할 수 없습니다. 잠시 후 다시 시도해주세요."
        ));
      }
      setFertilizerData(null);
    } finally {
      fertilizerRequestInFlight.current = false;
      finishGlobalLoading?.();
      if (isMounted.current) setIsFertilizerLoading(false);
    }
  };

  return {
    address,
    addressResults,
    changeAddress,
    changeCropName,
    closeErrorModal: () => setIsErrorModalOpen(false),
    cropName,
    cropNames,
    error,
    isErrorModalOpen,
    fertilizerData,
    isFertilizerUnavailable,
    isAddressSearching,
    isFertilizerLoading,
    isSoilLoading,
    searchAddress,
    selectAddress,
    selectCrop,
    selectSample,
    selectedSample,
    serviceCapability,
    soilData,
    toastMessage,
  };
};
