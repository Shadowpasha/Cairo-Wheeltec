'use client';

import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { Flame, ShieldAlert, Wind, Activity } from 'lucide-react';
import { theme } from '@/lib/theme';
import RosConnection from '@/lib/ros/RosConnection';

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  height: 100%;
`;

const Card = styled.div`
  background: white;
  border-radius: ${theme.radius.lg};
  border: 3px solid ${theme.colors.border};
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  box-shadow: ${theme.shadows.soft};
  transition: border-color 0.2s, box-shadow 0.2s;
  
  &:hover {
    border-color: ${theme.colors.primary};
    box-shadow: ${theme.shadows.medium};
  }
`;

const CardHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
`;

const HeaderLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
`;

const IconWrapper = styled.div<{ $color: string }>`
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: white;
  border: 2px solid ${props => props.$color};
  display: flex;
  align-items: center;
  justify-content: center;
  color: ${props => props.$color};
  flex-shrink: 0;
`;

const TitleBlock = styled.div`
  line-height: 1.1;
`;

const Label = styled.div`
  font-size: 11px;
  font-weight: 900;
  color: ${theme.colors.text};
  text-transform: uppercase;
  letter-spacing: 0.5px;
`;

const SubLabel = styled.div`
  font-size: 8px;
  font-weight: 700;
  color: ${theme.colors.textLight};
  text-transform: uppercase;
`;

const StatusPill = styled.span<{ $color: string }>`
  font-size: 8px;
  font-weight: 900;
  padding: 2px 7px;
  border-radius: 999px;
  background: ${props => props.$color}15;
  color: ${props => props.$color};
  border: 1px solid ${props => props.$color}40;
  letter-spacing: 0.4px;
`;

const MainValueRow = styled.div`
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-top: 6px;
  margin-bottom: 4px;
`;

const Value = styled.div`
  font-size: 28px;
  font-weight: 900;
  color: ${theme.colors.text};
  letter-spacing: -0.5px;
  line-height: 1;
`;

const Unit = styled.span`
  font-size: 11px;
  font-weight: 800;
  color: ${theme.colors.textLight};
`;

const LevelMeter = styled.div<{ $percent: number; $fillColor: string }>`
  width: 100%;
  height: 6px;
  background: ${theme.colors.background};
  border-radius: 3px;
  overflow: hidden;
  position: relative;
  margin-top: 6px;

  &::after {
    content: '';
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: ${props => Math.min(100, Math.max(0, props.$percent))}%;
    background: ${props => props.$fillColor};
    border-radius: 3px;
    transition: width 0.4s ease;
  }
`;

const GasMatrix = styled.div`
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 4px 8px;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px dashed ${theme.colors.border};
`;

const GasItem = styled.div`
  display: flex;
  justify-content: space-between;
  font-size: 9px;
  font-weight: 700;
  color: ${theme.colors.textLight};

  span.val {
    color: ${theme.colors.text};
    font-weight: 800;
  }
`;

const FooterNote = styled.div`
  font-size: 8px;
  font-weight: 700;
  color: ${theme.colors.textLight};
  margin-top: 6px;
  display: flex;
  justify-content: space-between;
`;

export default function SensorGrid() {
  const [methanePpm, setMethanePpm] = useState(42.0);
  const [flammableLel, setFlammableLel] = useState(2.3);
  const [airQualityAqi, setAirQualityAqi] = useState(32);
  const [voltages, setVoltages] = useState<number[]>([0.485, 0.460, 1.928, 0.550]);
  const [isLiveHardware, setIsLiveHardware] = useState(false);

  useEffect(() => {
    const ros = RosConnection.getInstance();

    // 1. Methane (CH4) Topic from MQ-4 (ADS1115 AIN1)
    const methaneTopic = ros.createTopic('/sensor/methane', 'std_msgs/Float32');
    if (methaneTopic) {
      methaneTopic.subscribe((message: any) => {
        if (typeof message.data === 'number') {
          setMethanePpm(parseFloat(message.data.toFixed(1)));
          setIsLiveHardware(true);
        }
      });
    }

    // 2. Flammable Gases Topic from MQ-9 (ADS1115 AIN2)
    const flammableTopic = ros.createTopic('/sensor/flammable', 'std_msgs/Float32');
    if (flammableTopic) {
      flammableTopic.subscribe((message: any) => {
        if (typeof message.data === 'number') {
          setFlammableLel(parseFloat(message.data.toFixed(1)));
          setIsLiveHardware(true);
        }
      });
    }

    // 3. Air Quality Topic from MQ-135 (ADS1115 AIN0)
    const airTopic = ros.createTopic('/sensor/air_quality', 'std_msgs/Float32');
    if (airTopic) {
      airTopic.subscribe((message: any) => {
        if (typeof message.data === 'number') {
          setAirQualityAqi(Math.round(message.data));
          setIsLiveHardware(true);
        }
      });
    }

    // 4. Raw ADC Voltages [A0, A1, A2, A3] from ADS1115
    const voltTopic = ros.createTopic('/sensor/ads1115/voltages', 'std_msgs/Float32MultiArray');
    if (voltTopic) {
      voltTopic.subscribe((message: any) => {
        if (Array.isArray(message.data) && message.data.length >= 3) {
          setVoltages(message.data.map((v: number) => parseFloat(v.toFixed(3))));
          setIsLiveHardware(true);
        }
      });
    }

    return () => {
      if (methaneTopic) methaneTopic.unsubscribe();
      if (flammableTopic) flammableTopic.unsubscribe();
      if (airTopic) airTopic.unsubscribe();
      if (voltTopic) voltTopic.unsubscribe();
    };
  }, []);

  const vAin0 = voltages[0] !== undefined ? `${voltages[0].toFixed(3)}V` : '--';
  const vAin1 = voltages[1] !== undefined ? `${voltages[1].toFixed(3)}V` : '--';
  const vAin2 = voltages[2] !== undefined ? `${voltages[2].toFixed(3)}V` : '--';

  return (
    <Grid>
      {/* 1. Methane Card (MQ-4 on AIN1) */}
      <Card>
        <div>
          <CardHeader>
            <HeaderLeft>
              <IconWrapper $color="#FF9500">
                <Flame size={18} />
              </IconWrapper>
              <TitleBlock>
                <Label>Methane (CH₄)</Label>
                <SubLabel>MQ-4 · ADS1115 AIN1</SubLabel>
              </TitleBlock>
            </HeaderLeft>
            <StatusPill $color={methanePpm < 500 ? theme.colors.success : theme.colors.danger}>
              {isLiveHardware ? (methanePpm < 500 ? 'LIVE · NOMINAL' : 'LIVE · ALERT') : 'NOMINAL'}
            </StatusPill>
          </CardHeader>

          <MainValueRow>
            <Value>{methanePpm}</Value>
            <Unit>PPM</Unit>
          </MainValueRow>

          <LevelMeter
            $percent={(methanePpm / 1000) * 100}
            $fillColor={methanePpm < 250 ? '#34C759' : methanePpm < 750 ? '#FF9500' : '#FF3B30'}
          />
        </div>

        <FooterNote>
          <span>ADC A1: {vAin1}</span>
          <span>THRESHOLD: 1,000 PPM</span>
        </FooterNote>
      </Card>

      {/* 2. Flammable Gases Card (MQ-9 on AIN2) */}
      <Card>
        <div>
          <CardHeader>
            <HeaderLeft>
              <IconWrapper $color={theme.colors.primary}>
                <ShieldAlert size={18} />
              </IconWrapper>
              <TitleBlock>
                <Label>Flammable Gases</Label>
                <SubLabel>MQ-9 · ADS1115 AIN2</SubLabel>
              </TitleBlock>
            </HeaderLeft>
            <StatusPill $color={flammableLel < 10 ? theme.colors.success : theme.colors.danger}>
              {isLiveHardware ? (flammableLel < 10 ? 'LIVE · SAFE' : 'LIVE · HAZARD') : 'SAFE'}
            </StatusPill>
          </CardHeader>

          <MainValueRow>
            <Value>{flammableLel}</Value>
            <Unit>% LEL</Unit>
          </MainValueRow>

          <LevelMeter
            $percent={(flammableLel / 25) * 100}
            $fillColor={flammableLel < 5 ? '#34C759' : flammableLel < 10 ? '#FF9500' : '#FF3B30'}
          />
        </div>

        <GasMatrix>
          <GasItem><span>SENSOR VOLTAGE</span><span className="val">{vAin2}</span></GasItem>
          <GasItem><span>LPG / PROPANE</span><span className="val">{flammableLel}%</span></GasItem>
          <GasItem><span>CARBON MONOXIDE</span><span className="val">ACTIVE</span></GasItem>
          <GasItem><span>ALARM GATE</span><span className="val">10% LEL</span></GasItem>
        </GasMatrix>
      </Card>

      {/* 3. General Air Quality Card (MQ-135 on AIN0) */}
      <Card>
        <div>
          <CardHeader>
            <HeaderLeft>
              <IconWrapper $color="#34C759">
                <Wind size={18} />
              </IconWrapper>
              <TitleBlock>
                <Label>General Air Quality</Label>
                <SubLabel>MQ-135 · ADS1115 AIN0</SubLabel>
              </TitleBlock>
            </HeaderLeft>
            <StatusPill $color={airQualityAqi <= 50 ? theme.colors.success : '#FF9500'}>
              {isLiveHardware ? (airQualityAqi <= 50 ? 'LIVE · GOOD' : 'LIVE · MODERATE') : (airQualityAqi <= 50 ? 'GOOD' : 'MODERATE')}
            </StatusPill>
          </CardHeader>

          <MainValueRow>
            <Value>{airQualityAqi}</Value>
            <Unit>AQI</Unit>
          </MainValueRow>

          <LevelMeter
            $percent={(airQualityAqi / 150) * 100}
            $fillColor={airQualityAqi <= 50 ? '#34C759' : '#FF9500'}
          />
        </div>

        <GasMatrix>
          <GasItem><span>SENSOR VOLTAGE</span><span className="val">{vAin0}</span></GasItem>
          <GasItem><span>POLLUTION INDEX</span><span className="val">{airQualityAqi} AQI</span></GasItem>
          <GasItem><span>MULTI-GAS CORE</span><span className="val">NH₃ / CO₂ / NOₓ</span></GasItem>
          <GasItem><span>TARGET RANGE</span><span className="val">&lt; 50 AQI</span></GasItem>
        </GasMatrix>
      </Card>
    </Grid>
  );
}
